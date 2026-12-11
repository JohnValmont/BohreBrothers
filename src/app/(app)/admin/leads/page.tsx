import Link from "next/link";
import type { LeadStatus, Prisma } from "@prisma/client";
import { PhoneCall, Plus } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { addDays, formatDateIN, formatDateTimeIN, todayIST, toISODate } from "@/lib/core/dates";
import { Badge, Card, EmptyState, Input, PageHeader, Pagination, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { FormDialog } from "@/components/admin/form-dialog";
import { addLead, logActivity } from "./actions";

export const metadata = { title: "Leads & follow-ups" };
const PAGE = 30;
const STATUS: LeadStatus[] = ["NEW", "CONTACTED", "TEST_DRIVE", "NEGOTIATION", "WON", "LOST"];
const TONE: Record<LeadStatus, "info" | "warn" | "good" | "bad" | "neutral"> = { NEW: "info", CONTACTED: "neutral", TEST_DRIVE: "warn", NEGOTIATION: "warn", WON: "good", LOST: "bad" };
const label = (s: string) => s.replace("_", " ").toLowerCase();

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string }> }) {
  const user = await requireUser("leads.manage");
  const { view = "due", q = "", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const asOf = todayIST();
  const open: Prisma.LeadWhereInput = { status: { notIn: ["WON", "LOST"] } };
  const where: Prisma.LeadWhereInput = {
    ...(view === "due" ? { ...open, OR: [{ nextFollowUp: { lte: addDays(asOf, 1) } }, { status: "NEW" }] } : view === "open" ? open : STATUS.includes(view as LeadStatus) ? { status: view as LeadStatus } : {}),
    ...(q.trim() ? { AND: [{ OR: [{ name: { contains: q.trim(), mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || q } }] }] } : {}),
  };
  const [rows, count, models, staff, byStatus, wonMonth] = await Promise.all([
    db.lead.findMany({ where, orderBy: [{ nextFollowUp: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], skip: (page - 1) * PAGE, take: PAGE, include: { model: { select: { name: true } }, assignedTo: { select: { name: true } }, activities: { orderBy: { createdAt: "desc" }, take: 2 } } }),
    db.lead.count({ where }),
    db.vehicleModel.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.lead.groupBy({ by: ["status"], _count: true }),
    db.lead.count({ where: { status: "WON", updatedAt: { gte: new Date(asOf.getUTCFullYear(), asOf.getUTCMonth(), 1) } } }),
  ]);
  const n = (s: LeadStatus) => byStatus.find((x) => x.status === s)?._count ?? 0;
  const total = byStatus.reduce((a, b) => a + b._count, 0);
  const conv = n("WON") + n("LOST") ? Math.round((n("WON") / (n("WON") + n("LOST"))) * 100) : 0;
  const views: [string, string][] = [["due", "Due today"], ["open", "All open"], ...STATUS.map((s) => [s, label(s)] as [string, string]), ["all", "Everything"]];
  return (
    <>
      <PageHeader title="Leads & follow-ups" description="Website enquiries and test-drive requests land here automatically. Log every call so nobody is forgotten."
        actions={<FormDialog title="Add lead" trigger="Add lead" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} action={addLead} fields={[
          { name: "name", label: "Name", required: true }, { name: "phone", label: "Mobile", type: "tel", required: true, inputMode: "tel" },
          { name: "city", label: "City" }, { name: "email", label: "Email", type: "email" },
          { name: "modelId", label: "Interested in", type: "select", options: [{ value: "", label: "Not sure yet" }, ...models.map((m) => ({ value: m.id, label: m.name }))] },
          { name: "type", label: "Type", type: "select", options: [{ value: "ENQUIRY", label: "Enquiry" }, { value: "TEST_DRIVE", label: "Test drive" }, { value: "CALLBACK", label: "Call back" }] },
          { name: "source", label: "Source", type: "select", defaultValue: "WALK_IN", options: ["WALK_IN", "PHONE", "WHATSAPP", "REFERRAL", "SOCIAL", "WEBSITE"].map((v) => ({ value: v, label: label(v) })) },
          { name: "assignedToId", label: "Assign to", type: "select", defaultValue: user.id, options: staff.map((s) => ({ value: s.id, label: s.name })) },
          { name: "nextFollowUp", label: "Next follow-up", type: "date", defaultValue: toISODate(addDays(asOf, 1)) },
          { name: "message", label: "Notes", type: "textarea" },
        ]} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Open leads" value={String(total - n("WON") - n("LOST"))} sub={`${n("NEW")} new, not yet contacted`} tone={n("NEW") ? "warn" : undefined} />
        <Stat label="Test drives / negotiating" value={`${n("TEST_DRIVE")} / ${n("NEGOTIATION")}`} />
        <Stat label="Won this month" value={String(wonMonth)} tone="good" />
        <Stat label="Win rate (closed leads)" value={`${conv}%`} sub={`${n("WON")} won · ${n("LOST")} lost`} />
      </div>
      <nav className="mb-4 flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1" aria-label="Lead views">
        {views.map(([k, l]) => <Link key={k} href={`/admin/leads?view=${k}`} aria-current={view === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm capitalize ${view === k ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>{l}</Link>)}
      </nav>
      <Card>
        <form className="border-b border-line p-4" role="search"><input type="hidden" name="view" value={view} /><Input name="q" defaultValue={q} placeholder="Name or mobile…" aria-label="Search leads" className="max-w-sm" /></form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Lead</Th><Th>Interest</Th><Th>Status</Th><Th>Follow-up</Th><Th>Last activity</Th><Th>Owner</Th><Th /></tr></thead>
            <tbody>{rows.map((l) => {
              const late = l.nextFollowUp && l.nextFollowUp < asOf;
              return (
                <tr key={l.id} className="align-top">
                  <Td><span className="font-medium">{l.name}</span><span className="block text-xs text-ink-3"><a href={`tel:+91${l.phone}`} className="num hover:underline">{l.phone}</a>{l.city ? ` · ${l.city}` : ""} · {label(l.source)}</span></Td>
                  <Td>{l.model?.name ?? "—"}<span className="block text-xs text-ink-3">{label(l.type)}{l.preferredDate ? ` · ${formatDateIN(l.preferredDate)}` : ""}</span></Td>
                  <Td><Badge tone={TONE[l.status]}>{label(l.status)}</Badge></Td>
                  <Td>{l.nextFollowUp ? <span className={late ? "text-bad" : ""}>{formatDateIN(l.nextFollowUp)}{late ? " (late)" : ""}</span> : "—"}</Td>
                  <Td className="max-w-xs text-sm text-ink-2">{l.activities[0] ? <>{l.activities[0].note}<span className="block text-xs text-ink-3">{l.activities[0].author} · {formatDateTimeIN(l.activities[0].createdAt)}</span></> : l.message ?? <span className="text-ink-3">No activity yet</span>}</Td>
                  <Td className="text-ink-2">{l.assignedTo?.name ?? "—"}</Td>
                  <Td>
                    <div className="flex flex-col items-start gap-1">
                      <a className="text-sm text-brand hover:underline" target="_blank" rel="noreferrer" href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(`Namaste ${l.name}, this is Bohre Brothers EV, Gwalior. Thank you for your interest${l.model ? ` in the ${l.model.name}` : ""}. When would be a good time for a test ride?`)}`}>WhatsApp</a>
                      <FormDialog title={`Log follow-up · ${l.name}`} trigger="Log call" triggerVariant="ghost" action={logActivity} fields={[
                        { name: "id", label: "", type: "hidden", defaultValue: l.id },
                        { name: "note", label: "What happened?", type: "textarea", required: true, placeholder: "Called, wants test ride on Sunday…" },
                        { name: "status", label: "Status", type: "select", defaultValue: l.status === "NEW" ? "CONTACTED" : l.status, options: STATUS.map((s) => ({ value: s, label: label(s) })) },
                        { name: "nextFollowUp", label: "Next follow-up", type: "date", defaultValue: toISODate(addDays(asOf, 2)) },
                        { name: "lostReason", label: "If lost, why?", placeholder: "Price, bought elsewhere, range…" },
                        { name: "assignedToId", label: "Owner", type: "select", defaultValue: l.assignedToId ?? "", options: [{ value: "", label: "Keep" }, ...staff.map((s) => ({ value: s.id, label: s.name }))] },
                      ]} />
                      {l.status !== "WON" && <Link className="text-sm text-ink-2 hover:underline" href={l.customerId ? `/admin/billing/new?customer=${l.customerId}` : `/admin/customers/new?name=${encodeURIComponent(l.name)}&phone=${l.phone}${l.city ? `&city=${encodeURIComponent(l.city)}` : ""}&next=${encodeURIComponent("/admin/billing/new")}`}>Convert → bill</Link>}
                    </div>
                  </Td>
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState icon={<PhoneCall className="size-5" />} title={view === "due" ? "No follow-ups due" : "No leads here"} description="New website enquiries appear automatically." />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n2) => `/admin/leads?view=${view}&q=${encodeURIComponent(q)}&page=${n2}`} />
      </Card>
    </>
  );
}
