import "server-only";
import { addDays, daysBetween, formatDateIN, todayIST } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { db } from "../db";
import { env } from "../env";
import { sendEmail, sendWhatsApp, type Delivery } from "../notify";
import { outstandingOf, refreshLateFees } from "./emi";

type Draft = { kind: string; title: string; body: string; link: string; dedupeKey: string; customerPhone?: string; customerText?: string };

const OVERDUE_STEPS = [1, 7, 15, 30, 60];

/**
 * Daily job (idempotent: every reminder has a dedupe key, so running it twice sends nothing new).
 * Creates in-app notifications and, when configured, emails the agency and WhatsApps customers.
 */
export async function runReminders(asOf: Date = todayIST(), opts: { deliver?: boolean } = {}) {
  const deliver = opts.deliver ?? true;
  const agency = await db.agencyProfile.findUnique({ where: { id: 1 } });
  const daysBefore = agency?.reminderDaysBefore ?? 3;
  const drafts: Draft[] = [];

  // EMI — accrue late fees first so amounts are current
  const plans = await db.emiPlan.findMany({ where: { status: { in: ["ACTIVE", "DEFAULTED"] } }, include: { installments: true, customer: true } });
  for (const plan of plans) {
    await refreshLateFees(db as never, plan, asOf);
    for (const i of plan.installments) {
      if (i.status === "PAID" || i.status === "WAIVED") continue;
      const d = daysBetween(i.dueDate, asOf); // negative = days until due
      const amt = formatINR(outstandingOf(i, plan, asOf).total, { decimals: 0 });
      const who = `${plan.customer.name} (${plan.customer.phone})`;
      const link = `/admin/emi/${plan.id}`;
      if (d === -daysBefore) drafts.push({ kind: "EMI_UPCOMING", title: `EMI due in ${daysBefore} days`, body: `${who}: instalment ${i.number} of ${amt} due ${formatDateIN(i.dueDate)}`, link, dedupeKey: `emi-up:${i.id}`, customerPhone: plan.customer.phone, customerText: `Namaste ${plan.customer.name}, your EMI ${i.number} of ${amt} is due on ${formatDateIN(i.dueDate)}. — Bohre Brothers EV` });
      else if (d === 0) drafts.push({ kind: "EMI_DUE", title: "EMI due today", body: `${who}: instalment ${i.number} of ${amt}`, link, dedupeKey: `emi-due:${i.id}`, customerPhone: plan.customer.phone, customerText: `Namaste ${plan.customer.name}, your EMI ${i.number} of ${amt} is due today. — Bohre Brothers EV` });
      else if (d > 0) {
        const step = [...OVERDUE_STEPS].reverse().find((s) => d >= s);
        if (step) drafts.push({ kind: "EMI_OVERDUE", title: `EMI overdue ${d} day${d > 1 ? "s" : ""}`, body: `${who}: instalment ${i.number}, ${amt} incl. late fee`, link, dedupeKey: `emi-od:${i.id}:${step}`, customerPhone: plan.customer.phone, customerText: `Namaste ${plan.customer.name}, your EMI ${i.number} (${amt} incl. late fee) is overdue. Please pay at the earliest. — Bohre Brothers EV` });
      }
    }
  }

  // CRM follow-ups due today or missed
  const leads = await db.lead.findMany({ where: { status: { notIn: ["WON", "LOST"] }, nextFollowUp: { lte: addDays(asOf, 1) } }, include: { assignedTo: true } });
  for (const l of leads) {
    drafts.push({ kind: "FOLLOW_UP", title: "Follow-up due", body: `${l.name} (${l.phone})${l.assignedTo ? ` · ${l.assignedTo.name}` : ""}`, link: `/admin/leads?focus=${l.id}`, dedupeKey: `fu:${l.id}:${asOf.toISOString().slice(0, 10)}` });
  }

  // Service due in the next 3 days
  const services = await db.serviceRecord.findMany({ where: { nextServiceDate: { gte: asOf, lte: addDays(asOf, 3) } }, include: { customer: true, unit: { include: { model: true } } } });
  for (const s of services) {
    drafts.push({ kind: "SERVICE_DUE", title: "Service due", body: `${s.customer.name} · ${s.unit.model.name} (${s.unit.chassisNo}) on ${formatDateIN(s.nextServiceDate)}`, link: `/admin/service`, dedupeKey: `svc:${s.id}`, customerPhone: s.customer.phone, customerText: `Namaste ${s.customer.name}, your ${s.unit.model.name} is due for service on ${formatDateIN(s.nextServiceDate)}. Call us to book a slot. — Bohre Brothers EV` });
  }

  // Insurance renewals in the next 15 days
  const renewals = await db.sale.findMany({ where: { insuranceExpiry: { gte: asOf, lte: addDays(asOf, 15) } }, include: { customer: true, unit: { include: { model: true } } } });
  for (const s of renewals) {
    drafts.push({ kind: "INSURANCE_RENEWAL", title: "Insurance renewal due", body: `${s.customer.name} · ${s.unit.model.name} · expires ${formatDateIN(s.insuranceExpiry)}`, link: `/admin/paperwork`, dedupeKey: `ins:${s.id}:${s.insuranceExpiry?.toISOString().slice(0, 10)}` });
  }

  // Insert; skip any dedupe key we already have
  const existing = new Set((await db.notification.findMany({ where: { dedupeKey: { in: drafts.map((d) => d.dedupeKey) } }, select: { dedupeKey: true } })).map((n) => n.dedupeKey));
  const fresh = drafts.filter((d) => !existing.has(d.dedupeKey));
  let created = 0;
  const e = env();
  for (const d of fresh) {
    const log: Delivery[] = [];
    if (deliver) {
      if (e.NOTIFY_EMAIL && ["EMI_DUE", "EMI_OVERDUE", "EMI_UPCOMING", "INSURANCE_RENEWAL"].includes(d.kind)) log.push(await sendEmail(e.NOTIFY_EMAIL, `[Bohre EV] ${d.title}`, `${d.body}\n\n${e.APP_URL}${d.link}`));
      if (agency?.whatsapp && e.WHATSAPP_TOKEN && d.kind === "EMI_OVERDUE") log.push(await sendWhatsApp(agency.whatsapp, `${d.title}: ${d.body}`));
      if (agency?.remindCustomers && d.customerPhone && d.customerText) log.push(await sendWhatsApp(d.customerPhone, d.customerText));
    }
    try {
      await db.notification.create({ data: { kind: d.kind, title: d.title, body: d.body, link: d.link, dedupeKey: d.dedupeKey, channels: ["in_app", ...log.filter((l) => l.ok).map((l) => l.channel)], deliveryLog: log } });
      created++;
    } catch {
      /* unique violation from a concurrent run — fine */
    }
  }
  return { created, considered: drafts.length };
}
