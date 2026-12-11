import "server-only";
import { z } from "zod";
import { dateOnly, formatDateIN, todayIST } from "@/lib/core/dates";
import { D, formatINR, toMoneyString } from "@/lib/core/money";
import { cashVariance, monthKey } from "@/lib/core/owner-finance";
import { isoDate, money, PAYMENT_MODES } from "@/lib/validation";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { dayCashTotals } from "../queries/money";
import { BusinessError } from "./billing";

type Actor = { id: string; name: string };
const note = z.string().trim().max(300).optional().transform((v) => v || null);
const positive = money.refine((v) => Number(v) > 0, "Amount must be more than zero");
const signed = z.string().trim().regex(/^-?\d{1,12}(\.\d{1,2})?$/, "Enter an amount like 25000 or -1500");

function notFuture(d: Date) {
  if (d > todayIST()) throw new BusinessError("The date cannot be in the future.");
  return d;
}

// ── Owner movements: opening balance, capital, drawings, transfers ──

export const movementSchema = z.object({
  kind: z.enum(["OPENING", "CAPITAL", "DRAWING", "TRANSFER"]),
  account: z.enum(["CASH", "BANK"]),
  amount: signed,
  date: isoDate,
  notes: note,
}).superRefine((v, ctx) => {
  if (v.kind !== "OPENING" && !(Number(v.amount) > 0)) ctx.addIssue({ code: "custom", path: ["amount"], message: "Amount must be more than zero" });
});

const KIND_LABEL = { OPENING: "Opening balance", CAPITAL: "Capital added", DRAWING: "Owner drawing", TRANSFER: "Transfer" } as const;

export async function recordMovement(input: z.infer<typeof movementSchema>, actor: Actor) {
  const date = notFuture(dateOnly(input.date));
  if (input.kind === "OPENING") {
    const dup = await db.moneyMovement.findFirst({ where: { kind: "OPENING", account: input.account, deletedAt: null } });
    if (dup) throw new BusinessError(`An opening balance for ${input.account === "CASH" ? "cash" : "bank"} already exists. Delete it first to change it.`);
  }
  const toAccount = input.kind === "TRANSFER" ? (input.account === "CASH" ? "BANK" : "CASH") : null;
  const defaultNote = input.kind === "TRANSFER" ? (input.account === "CASH" ? "Cash deposited in bank" : "Cash withdrawn from bank") : KIND_LABEL[input.kind];
  const m = await db.moneyMovement.create({
    data: { kind: input.kind, account: input.account, toAccount, amount: toMoneyString(input.amount), date, notes: input.notes ?? defaultNote, createdById: actor.id },
  });
  await audit({ actorId: actor.id, action: "create", entity: "MoneyMovement", entityId: m.id, summary: `${KIND_LABEL[input.kind]} ₹${m.amount} (${input.account.toLowerCase()})`, after: m });
  return m;
}

export async function deleteMovement(id: string, actor: Actor) {
  const m = await db.moneyMovement.findUniqueOrThrow({ where: { id } });
  if (m.deletedAt) return;
  if (m.sourceType === "CASH_CLOSE") throw new BusinessError("This adjustment came from a day close. Reopen that day instead.");
  await db.moneyMovement.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ actorId: actor.id, action: "delete", entity: "MoneyMovement", entityId: id, summary: `Deleted ${m.kind.toLowerCase()} ₹${m.amount}`, before: m });
}

// ── Day close (blind cash count) ──

export const closeSchema = z.object({ date: isoDate, counted: money, notes: note });

export async function closeDay(input: z.infer<typeof closeSchema>, actor: Actor) {
  const date = notFuture(dateOnly(input.date));
  return db.$transaction(async (tx) => {
    if (await tx.cashClose.findUnique({ where: { date } })) throw new BusinessError(`${formatDateIN(date)} is already closed.`);
    const { expected } = await dayCashTotals(date);
    const { variance, label } = cashVariance(expected, input.counted);
    const c = await tx.cashClose.create({
      data: { date, expected: toMoneyString(expected), counted: toMoneyString(input.counted), variance: toMoneyString(variance), notes: input.notes, closedById: actor.id, closedByName: actor.name },
    });
    if (!variance.isZero()) {
      await tx.moneyMovement.create({
        data: { kind: "ADJUSTMENT", account: "CASH", amount: toMoneyString(variance), date, notes: `Cash ${label} at day close${input.notes ? ` · ${input.notes}` : ""}`, sourceType: "CASH_CLOSE", sourceId: c.id, createdById: actor.id },
      });
    }
    await audit({ actorId: actor.id, action: "create", entity: "CashClose", entityId: c.id, summary: `Closed ${formatDateIN(date)}: counted ${formatINR(input.counted)}, ${label}${variance.isZero() ? "" : ` ${formatINR(variance.abs())}`}`, after: c }, tx);
    return c;
  });
}

export async function reopenDay(id: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const c = await tx.cashClose.findUniqueOrThrow({ where: { id } });
    await tx.moneyMovement.updateMany({ where: { sourceType: "CASH_CLOSE", sourceId: id, deletedAt: null }, data: { deletedAt: new Date() } });
    await tx.cashClose.delete({ where: { id } });
    await audit({ actorId: actor.id, action: "delete", entity: "CashClose", entityId: id, summary: `Reopened ${formatDateIN(c.date)} (was ${c.variance.isZero() ? "matched" : `variance ₹${c.variance}`})`, before: c }, tx);
  });
}

// ── Budgets ──

export const budgetSchema = z.object({ categoryId: z.string().min(1), monthly: z.union([money, z.literal("")]) });

export async function setBudget(input: z.infer<typeof budgetSchema>, actor: Actor) {
  const cat = await db.category.findUniqueOrThrow({ where: { id: input.categoryId } });
  if (cat.type !== "EXPENSE") throw new BusinessError("Budgets apply to expense categories.");
  if (!input.monthly || D(input.monthly).isZero()) {
    await db.budget.deleteMany({ where: { categoryId: cat.id } });
    await audit({ actorId: actor.id, action: "delete", entity: "Budget", entityId: cat.id, summary: `Removed budget for ${cat.name}` });
    return;
  }
  const monthly = toMoneyString(input.monthly);
  await db.budget.upsert({ where: { categoryId: cat.id }, update: { monthly }, create: { categoryId: cat.id, monthly } });
  await audit({ actorId: actor.id, action: "update", entity: "Budget", entityId: cat.id, summary: `Budget for ${cat.name}: ${formatINR(monthly, { decimals: 0 })} a month` });
}

// ── Monthly bills ──

export const billSchema = z.object({
  id: z.string().optional().transform((v) => v || undefined),
  name: z.string().trim().min(2, "Name required").max(80),
  categoryId: z.string().min(1, "Pick a category"),
  amount: positive,
  dueDay: z.coerce.number().int().min(1, "1 to 31").max(31, "1 to 31"),
  mode: z.enum(PAYMENT_MODES).refine((m) => m !== "IN_HOUSE_EMI", "Pick how you pay this bill"),
  party: z.string().trim().max(120).optional().transform((v) => v || null),
  active: z.string().optional().transform((v) => v === "on"),
});

export async function saveBill(input: z.infer<typeof billSchema>, actor: Actor) {
  const cat = await db.category.findUniqueOrThrow({ where: { id: input.categoryId } });
  if (cat.type !== "EXPENSE") throw new BusinessError("Pick an expense category.");
  const { id, ...data } = input;
  const b = id
    ? await db.recurringBill.update({ where: { id }, data: { ...data, amount: toMoneyString(data.amount) } })
    : await db.recurringBill.create({ data: { ...data, active: true, amount: toMoneyString(data.amount) } });
  await audit({ actorId: actor.id, action: id ? "update" : "create", entity: "RecurringBill", entityId: b.id, summary: `${id ? "Updated" : "Added"} monthly bill ${b.name} ₹${b.amount} on day ${b.dueDay}` });
  return b;
}

export async function deleteBill(id: string, actor: Actor) {
  const b = await db.recurringBill.delete({ where: { id } });
  await audit({ actorId: actor.id, action: "delete", entity: "RecurringBill", entityId: id, summary: `Removed monthly bill ${b.name}`, before: b });
}

export const payBillSchema = z.object({ id: z.string().min(1), amount: positive, date: isoDate, reference: z.string().trim().max(120).optional().transform((v) => v || null) });

/** Records this month's payment of a monthly bill as an ordinary (editable) expense entry. */
export async function payBill(input: z.infer<typeof payBillSchema>, actor: Actor) {
  const date = notFuture(dateOnly(input.date));
  const month = monthKey(date);
  return db.$transaction(async (tx) => {
    const b = await tx.recurringBill.findUniqueOrThrow({ where: { id: input.id } });
    // Claim the month first so two clicks cannot post the bill twice.
    const claimed = await tx.recurringBill.updateMany({ where: { id: b.id, OR: [{ lastPaidMonth: null }, { lastPaidMonth: { lt: month } }] }, data: { lastPaidMonth: month } });
    if (claimed.count !== 1) throw new BusinessError(`${b.name} is already marked paid for this month.`);
    const label = date.toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    const t = await tx.transaction.create({
      data: { type: "EXPENSE", categoryId: b.categoryId, amount: toMoneyString(input.amount), date, mode: b.mode, party: b.party, reference: input.reference, notes: `${b.name} · ${label}`, createdById: actor.id },
    });
    await tx.recurringBill.update({ where: { id: b.id }, data: { lastTxnId: t.id } });
    await audit({ actorId: actor.id, action: "create", entity: "Transaction", entityId: t.id, summary: `Paid monthly bill ${b.name} ₹${t.amount} (${label})`, after: t }, tx);
    return t;
  });
}

// ── Supplier payments ──

export const supplierPaymentSchema = z.object({
  id: z.string().min(1), amount: positive, paidOn: isoDate,
  mode: z.enum(PAYMENT_MODES).refine((m) => m !== "IN_HOUSE_EMI", "Pick how you paid"),
  reference: z.string().trim().max(120).optional().transform((v) => v || null),
});

/** Pays (part of) a purchase bill. Keeps Purchase.amountPaid as the running total and records the dated payment. */
export async function paySupplier(tx: Tx, p: { purchaseId: string; amount: string; paidOn: Date; mode: (typeof PAYMENT_MODES)[number]; reference?: string | null; notes?: string | null }, actor: Actor) {
  const pu = await tx.purchase.findUniqueOrThrow({ where: { id: p.purchaseId } });
  const paid = D(pu.amountPaid).plus(p.amount);
  if (paid.gt(pu.total)) throw new BusinessError(`Only ₹${D(pu.total).minus(pu.amountPaid).toFixed(2)} is due on this bill.`);
  await tx.purchase.update({ where: { id: pu.id }, data: { amountPaid: toMoneyString(paid), status: paid.eq(pu.total) ? "PAID" : pu.status } });
  const sp = await tx.supplierPayment.create({ data: { purchaseId: pu.id, amount: toMoneyString(p.amount), paidOn: p.paidOn, mode: p.mode, reference: p.reference, notes: p.notes, createdById: actor.id } });
  await audit({ actorId: actor.id, action: "update", entity: "Purchase", entityId: pu.id, summary: `Paid ₹${sp.amount} on ${pu.billNo} by ${p.mode.toLowerCase().replace("_", " ")}` }, tx);
  return sp;
}

export async function recordSupplierPayment(input: z.infer<typeof supplierPaymentSchema>, actor: Actor) {
  const paidOn = notFuture(dateOnly(input.paidOn));
  return db.$transaction((tx) => paySupplier(tx, { purchaseId: input.id, amount: input.amount, paidOn, mode: input.mode, reference: input.reference }, actor));
}
