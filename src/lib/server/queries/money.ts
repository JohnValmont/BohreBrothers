import "server-only";
import { Prisma } from "@prisma/client";
import { addDays, addMonthsClamped, daysBetween, startOfMonth, todayIST, toISODate } from "@/lib/core/dates";
import { D, type Decimal } from "@/lib/core/money";
import { ageingTotals, billState, budgetStatus, gstNet, type Account } from "@/lib/core/owner-finance";
import { db } from "../db";

/**
 * Every rupee that entered or left an account, as one signed line per event:
 *  - customer receipts (Payment) — the real money for bills and EMIs
 *  - income entries that are not already covered by a receipt (manual income, service charges)
 *  - all expense entries (manual and automatic, e.g. commission)
 *  - supplier payments
 *  - owner movements (opening, capital, drawings, transfers, day-close adjustments)
 * Income auto-posted from an invoice or an EMI receipt is left out: the Payment row already counts that money.
 * The mode → account mapping mirrors accountForMode() in src/lib/core/owner-finance.ts.
 */
const acct = (col: Prisma.Sql) => Prisma.sql`CASE WHEN ${col}::text = 'CASH' THEN 'CASH' WHEN ${col}::text = 'IN_HOUSE_EMI' THEN NULL ELSE 'BANK' END`;

const LINES = Prisma.sql`
  SELECT p."paidOn" AS date, ${acct(Prisma.sql`p.mode`)} AS account, p.amount AS amount,
         'receipt' AS kind, ('Receipt ' || p."receiptNo" || ' · ' || c.name) AS label, ('/admin/customers/' || c.id) AS link, p."createdAt" AS at
    FROM "Payment" p JOIN "Customer" c ON c.id = p."customerId"
  UNION ALL
  SELECT t.date, ${acct(Prisma.sql`t.mode`)}, t.amount, 'income', (cat.name || COALESCE(' · ' || t.party, '')), '/admin/finance', t."createdAt"
    FROM "Transaction" t JOIN "Category" cat ON cat.id = t."categoryId"
   WHERE t."deletedAt" IS NULL AND t.type = 'INCOME' AND (t."sourceType" IS NULL OR t."sourceType" NOT IN ('INVOICE', 'PAYMENT'))
  UNION ALL
  SELECT t.date, ${acct(Prisma.sql`t.mode`)}, -t.amount, 'expense', (cat.name || COALESCE(' · ' || t.party, '')), '/admin/finance', t."createdAt"
    FROM "Transaction" t JOIN "Category" cat ON cat.id = t."categoryId"
   WHERE t."deletedAt" IS NULL AND t.type = 'EXPENSE'
  UNION ALL
  SELECT sp."paidOn", ${acct(Prisma.sql`sp.mode`)}, -sp.amount, 'supplier', ('Paid ' || s.name || ' · bill ' || pu."billNo"), '/admin/suppliers', sp."createdAt"
    FROM "SupplierPayment" sp JOIN "Purchase" pu ON pu.id = sp."purchaseId" JOIN "Supplier" s ON s.id = pu."supplierId"
  UNION ALL
  SELECT m.date, m.account::text,
         CASE m.kind WHEN 'DRAWING' THEN -m.amount WHEN 'TRANSFER' THEN -m.amount ELSE m.amount END,
         lower(m.kind::text), COALESCE(m.notes, initcap(m.kind::text)), '/admin/money/book', m."createdAt"
    FROM "MoneyMovement" m WHERE m."deletedAt" IS NULL
  UNION ALL
  SELECT m.date, m."toAccount"::text, m.amount, 'transfer', COALESCE(m.notes, 'Transfer'), '/admin/money/book', m."createdAt"
    FROM "MoneyMovement" m WHERE m."deletedAt" IS NULL AND m.kind = 'TRANSFER'`;

export type Balances = { CASH: Decimal; BANK: Decimal; total: Decimal };

/** Balance of each account at the end of `asOf` (inclusive). */
export async function balances(asOf: Date = todayIST()): Promise<Balances> {
  const rows = await db.$queryRaw<{ account: Account; amount: string }[]>`
    SELECT account, SUM(amount)::text AS amount FROM (${LINES}) l WHERE account IS NOT NULL AND date <= ${asOf} GROUP BY account`;
  const cash = D(rows.find((r) => r.account === "CASH")?.amount), bank = D(rows.find((r) => r.account === "BANK")?.amount);
  return { CASH: cash, BANK: bank, total: cash.plus(bank) };
}

export type BookLine = { date: Date; kind: string; label: string; link: string; amount: Decimal; running: Decimal };

/** Cash book (or bank book) for a date range with opening and closing balance and a running balance per line. */
export async function book(account: Account, from: Date, to: Date) {
  const [open] = await db.$queryRaw<{ amount: string | null }[]>`
    SELECT SUM(amount)::text AS amount FROM (${LINES}) l WHERE account = ${account} AND date < ${from}`;
  const rows = await db.$queryRaw<{ date: Date; kind: string; label: string; link: string; amount: string }[]>`
    SELECT date, kind, label, link, amount::text AS amount FROM (${LINES}) l
     WHERE account = ${account} AND date BETWEEN ${from} AND ${to} ORDER BY date, at`;
  let running = D(open?.amount);
  const opening = running;
  let inflow = D(0), outflow = D(0);
  const lines: BookLine[] = rows.map((r) => {
    const a = D(r.amount);
    running = running.plus(a);
    if (a.gt(0)) inflow = inflow.plus(a); else outflow = outflow.minus(a);
    return { date: r.date, kind: r.kind, label: r.label, link: r.link, amount: a, running };
  });
  return { opening, closing: running, inflow, outflow, lines };
}

/** Cash received and paid out on one day, used by the day close. */
export async function dayCashTotals(day: Date) {
  const r = await book("CASH", day, day);
  return { opening: r.opening, inflow: r.inflow, outflow: r.outflow, expected: r.closing, lines: r.lines };
}

/** Money customers owe: unpaid bill balances (cash and financer bills) and the in-house EMI book. */
export async function receivables(asOf: Date = todayIST()) {
  const bills = await db.$queryRaw<{ id: string; number: string; invoiceDate: Date; mode: string; customer: string; customerId: string; due: string }[]>`
    SELECT i.id, i.number, i."invoiceDate", i."paymentMode"::text AS mode, c.name AS customer, c.id AS "customerId", (i.total - i."amountPaid")::text AS due
      FROM "Invoice" i JOIN "Customer" c ON c.id = i."customerId"
     WHERE i.status = 'ISSUED' AND i."paymentMode" <> 'IN_HOUSE_EMI' AND i.total > i."amountPaid"
     ORDER BY i."invoiceDate"`;
  const [emi] = await db.$queryRaw<{ total: string | null; overdue: string | null; plans: bigint }[]>`
    SELECT SUM(x.amount - x."paidPrincipal" - x."paidInterest" + x."lateFeeCharged" - x."lateFeePaid")::text AS total,
           SUM(CASE WHEN x."dueDate" < ${asOf} THEN x.amount - x."paidPrincipal" - x."paidInterest" + x."lateFeeCharged" - x."lateFeePaid" ELSE 0 END)::text AS overdue,
           COUNT(DISTINCT x."planId") AS plans
      FROM "EmiInstallment" x JOIN "EmiPlan" p ON p.id = x."planId"
     WHERE p.status IN ('ACTIVE', 'DEFAULTED') AND x.status NOT IN ('PAID', 'WAIVED')`;
  const billRows = bills.map((b) => ({ ...b, due: D(b.due), days: daysBetween(b.invoiceDate, asOf) }));
  const billTotal = billRows.reduce((a, b) => a.plus(b.due), D(0));
  const financer = billRows.filter((b) => b.mode === "FINANCE").reduce((a, b) => a.plus(b.due), D(0));
  return {
    bills: billRows, billTotal, financer, ageing: ageingTotals(billRows.map((b) => ({ days: b.days, amount: b.due }))),
    emiTotal: D(emi?.total), emiOverdue: D(emi?.overdue), emiPlans: Number(emi?.plans ?? 0),
    total: billTotal.plus(D(emi?.total)),
  };
}

/** Money the business owes suppliers, oldest bill first. */
export async function payables(asOf: Date = todayIST()) {
  const rows = await db.$queryRaw<{ id: string; billNo: string; billDate: Date; supplier: string; total: string; due: string }[]>`
    SELECT pu.id, pu."billNo", pu."billDate", s.name AS supplier, pu.total::text AS total, (pu.total - pu."amountPaid")::text AS due
      FROM "Purchase" pu JOIN "Supplier" s ON s.id = pu."supplierId"
     WHERE pu.total > pu."amountPaid" ORDER BY pu."billDate"`;
  const bills = rows.map((r) => ({ ...r, total: D(r.total), due: D(r.due), days: daysBetween(r.billDate, asOf) }));
  return { bills, total: bills.reduce((a, b) => a.plus(b.due), D(0)), ageing: ageingTotals(bills.map((b) => ({ days: b.days, amount: b.due }))) };
}

/** Every expense category with this month's spend and its budget, budgets first, biggest spend first. */
export async function budgetsForMonth(month: Date = todayIST()) {
  const from = startOfMonth(month), to = addDays(addMonthsClamped(from, 1, 1), -1);
  const [cats, spend] = await Promise.all([
    db.category.findMany({ where: { type: "EXPENSE" }, include: { budget: true }, orderBy: { name: "asc" } }),
    db.transaction.groupBy({ by: ["categoryId"], where: { type: "EXPENSE", deletedAt: null, date: { gte: from, lte: to } }, _sum: { amount: true } }),
  ]);
  const rows = cats.map((c) => {
    const spent = D(spend.find((s) => s.categoryId === c.id)?._sum.amount);
    const budget = c.budget ? D(c.budget.monthly) : null;
    return { categoryId: c.id, name: c.name, spent, budget, ...budgetStatus(spent, budget ?? 0) };
  }).filter((r) => r.budget || r.spent.gt(0));
  rows.sort((a, b) => Number(!!b.budget) - Number(!!a.budget) || b.spent.comparedTo(a.spent));
  const budgeted = rows.filter((r) => r.budget);
  return {
    rows,
    totalBudget: budgeted.reduce((a, r) => a.plus(r.budget!), D(0)),
    totalSpentBudgeted: budgeted.reduce((a, r) => a.plus(r.spent), D(0)),
    totalSpent: rows.reduce((a, r) => a.plus(r.spent), D(0)),
  };
}

export async function recurringBills(today: Date = todayIST()) {
  const bills = await db.recurringBill.findMany({ include: { category: true }, orderBy: [{ active: "desc" }, { dueDay: "asc" }] });
  return bills.map((b) => ({ ...b, ...billState(b, today) }));
}

/** Output GST on issued bills vs input GST on purchase bills, per month. An estimate for planning, not a return. */
export async function gstByMonth(months = 6, today: Date = todayIST()) {
  const from = startOfMonth(addMonthsClamped(today, -(months - 1)));
  const [out, inp] = await Promise.all([
    db.$queryRaw<{ m: Date; amount: string }[]>`
      SELECT date_trunc('month', "invoiceDate")::date AS m, SUM(cgst + sgst + igst)::text AS amount
        FROM "Invoice" WHERE status = 'ISSUED' AND "invoiceDate" BETWEEN ${from} AND ${today} GROUP BY 1`,
    db.$queryRaw<{ m: Date; amount: string }[]>`
      SELECT date_trunc('month', "billDate")::date AS m, SUM("gstAmount")::text AS amount
        FROM "Purchase" WHERE status <> 'ORDERED' AND "billDate" BETWEEN ${from} AND ${today} GROUP BY 1`,
  ]);
  const rows = [];
  for (let m = from; m <= today; m = addMonthsClamped(m, 1, 1)) {
    const k = toISODate(m);
    const o = D(out.find((x) => toISODate(x.m) === k)?.amount), i = D(inp.find((x) => toISODate(x.m) === k)?.amount);
    rows.push({ label: m.toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }), output: o, input: i, ...gstNet(o, i) });
  }
  return rows.reverse();
}

/** Owner's capital in and drawings out over a period. */
export async function ownerFlows(from: Date, to: Date) {
  const rows = await db.moneyMovement.groupBy({ by: ["kind"], where: { deletedAt: null, kind: { in: ["CAPITAL", "DRAWING"] }, date: { gte: from, lte: to } }, _sum: { amount: true } });
  return { capital: D(rows.find((r) => r.kind === "CAPITAL")?._sum.amount), drawings: D(rows.find((r) => r.kind === "DRAWING")?._sum.amount) };
}

/** Cash in minus cash out, per month, across both accounts (owner movements excluded). */
export async function monthlyNetCash(months = 6, today: Date = todayIST()) {
  const from = startOfMonth(addMonthsClamped(today, -(months - 1)));
  const rows = await db.$queryRaw<{ m: Date; inflow: string; outflow: string }[]>`
    SELECT date_trunc('month', date)::date AS m,
           SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END)::text AS inflow,
           SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END)::text AS outflow
      FROM (${LINES}) l
     WHERE account IS NOT NULL AND kind IN ('receipt', 'income', 'expense', 'supplier') AND date BETWEEN ${from} AND ${today}
     GROUP BY 1`;
  const out = [];
  for (let m = from; m <= today; m = addMonthsClamped(m, 1, 1)) {
    const x = rows.find((r) => toISODate(r.m) === toISODate(m));
    out.push({ label: m.toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }), inflow: D(x?.inflow).toNumber(), outflow: D(x?.outflow).toNumber() });
  }
  return out;
}
