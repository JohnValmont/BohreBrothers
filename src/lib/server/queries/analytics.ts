import "server-only";
import { Prisma } from "@prisma/client";
import { addDays, addMonthsClamped, dateOnly, startOfMonth, todayIST, toISODate } from "@/lib/core/dates";
import { D } from "@/lib/core/money";
import { db } from "../db";

export type Range = { from: Date; to: Date; label: string };

export function parseRange(sp: { from?: string; to?: string; preset?: string }): Range {
  const today = todayIST();
  const preset = sp.preset ?? (sp.from || sp.to ? "custom" : "12m");
  if (preset === "custom" && sp.from && sp.to) {
    try { const f = dateOnly(sp.from), t = dateOnly(sp.to); if (f <= t) return { from: f, to: t, label: `${sp.from} → ${sp.to}` }; } catch { /* fall through */ }
  }
  switch (preset) {
    case "month": return { from: startOfMonth(today), to: today, label: "This month" };
    case "3m": return { from: startOfMonth(addMonthsClamped(today, -2)), to: today, label: "Last 3 months" };
    case "fy": { const y = today.getUTCMonth() >= 3 ? today.getUTCFullYear() : today.getUTCFullYear() - 1; return { from: new Date(Date.UTC(y, 3, 1)), to: today, label: `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}` }; }
    default: return { from: startOfMonth(addMonthsClamped(today, -11)), to: today, label: "Last 12 months" };
  }
}

/** The same-length window immediately before the range, for comparisons. */
export function previousRange(r: Range): Range {
  const len = Math.round((r.to.getTime() - r.from.getTime()) / 86400000) + 1;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1), label: "Previous period" };
}

const live = Prisma.sql`t."deletedAt" IS NULL`;

export async function plTotals(r: Range) {
  const rows = await db.$queryRaw<{ type: string; amount: string | null; cost: string | null }[]>`
    SELECT t.type, SUM(t.amount)::text AS amount, SUM(COALESCE(t."costAmount",0))::text AS cost
    FROM "Transaction" t WHERE ${live} AND t.date BETWEEN ${r.from} AND ${r.to} GROUP BY t.type`;
  const income = D(rows.find((x) => x.type === "INCOME")?.amount);
  const cogs = D(rows.find((x) => x.type === "INCOME")?.cost);
  const expense = D(rows.find((x) => x.type === "EXPENSE")?.amount);
  return { income, cogs, expense, grossProfit: income.minus(cogs), netProfit: income.minus(cogs).minus(expense) };
}

export async function monthlyPL(r: Range) {
  const rows = await db.$queryRaw<{ m: Date; type: string; amount: string; cost: string }[]>`
    SELECT date_trunc('month', t.date)::date AS m, t.type, SUM(t.amount)::text AS amount, SUM(COALESCE(t."costAmount",0))::text AS cost
    FROM "Transaction" t WHERE ${live} AND t.date BETWEEN ${r.from} AND ${r.to} GROUP BY 1, 2 ORDER BY 1`;
  const months: Date[] = [];
  for (let m = startOfMonth(r.from); m <= r.to; m = addMonthsClamped(m, 1, 1)) months.push(m);
  return months.map((m) => {
    const key = toISODate(m);
    const inc = rows.find((x) => toISODate(x.m) === key && x.type === "INCOME");
    const exp = rows.find((x) => toISODate(x.m) === key && x.type === "EXPENSE");
    const income = D(inc?.amount), cogs = D(inc?.cost), expense = D(exp?.amount);
    return {
      label: m.toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }),
      income: income.toNumber(), expense: expense.plus(cogs).toNumber(), opex: expense.toNumber(), cogs: cogs.toNumber(),
      profit: income.minus(cogs).minus(expense).toNumber(),
    };
  });
}

export async function expenseBreakdown(r: Range, top = 7) {
  const rows = await db.$queryRaw<{ name: string; amount: string }[]>`
    SELECT c.name, SUM(t.amount)::text AS amount FROM "Transaction" t JOIN "Category" c ON c.id = t."categoryId"
    WHERE ${live} AND t.type = 'EXPENSE' AND t.date BETWEEN ${r.from} AND ${r.to} GROUP BY c.name ORDER BY SUM(t.amount) DESC`;
  const head = rows.slice(0, top).map((x) => ({ label: x.name, amount: D(x.amount).toNumber() }));
  const rest = rows.slice(top).reduce((a, x) => a.plus(x.amount), D(0));
  return rest.gt(0) ? [...head, { label: "Other", amount: rest.toNumber() }] : head;
}

export async function incomeBreakdown(r: Range) {
  const rows = await db.$queryRaw<{ name: string; amount: string }[]>`
    SELECT c.name, SUM(t.amount)::text AS amount FROM "Transaction" t JOIN "Category" c ON c.id = t."categoryId"
    WHERE ${live} AND t.type = 'INCOME' AND t.date BETWEEN ${r.from} AND ${r.to} GROUP BY c.name ORDER BY SUM(t.amount) DESC`;
  return rows.map((x) => ({ label: x.name, amount: D(x.amount).toNumber() }));
}

/** Cash basis: money actually received (receipts + manual income) vs money paid out (expenses + supplier payments, on the day paid). */
export async function monthlyCashFlow(r: Range) {
  const inflow = await db.$queryRaw<{ m: Date; amount: string }[]>`
    SELECT date_trunc('month', m)::date AS m, SUM(a)::text AS amount FROM (
      SELECT p."paidOn" AS m, p.amount AS a FROM "Payment" p WHERE p."paidOn" BETWEEN ${r.from} AND ${r.to}
      UNION ALL
      SELECT t.date, t.amount FROM "Transaction" t WHERE ${live} AND t.type='INCOME' AND t."sourceType" IS NULL AND t.date BETWEEN ${r.from} AND ${r.to}
    ) x GROUP BY 1`;
  const outflow = await db.$queryRaw<{ m: Date; amount: string }[]>`
    SELECT date_trunc('month', m)::date AS m, SUM(a)::text AS amount FROM (
      SELECT t.date AS m, t.amount AS a FROM "Transaction" t WHERE ${live} AND t.type='EXPENSE' AND t.date BETWEEN ${r.from} AND ${r.to}
      UNION ALL
      SELECT sp."paidOn", sp.amount FROM "SupplierPayment" sp WHERE sp."paidOn" BETWEEN ${r.from} AND ${r.to}
    ) x GROUP BY 1`;
  const months: Date[] = [];
  for (let m = startOfMonth(r.from); m <= r.to; m = addMonthsClamped(m, 1, 1)) months.push(m);
  let running = D(0);
  return months.map((m) => {
    const k = toISODate(m);
    const i = D(inflow.find((x) => toISODate(x.m) === k)?.amount), o = D(outflow.find((x) => toISODate(x.m) === k)?.amount);
    running = running.plus(i).minus(o);
    return { label: m.toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }), inflow: i.toNumber(), outflow: o.toNumber(), net: i.minus(o).toNumber(), cumulative: running.toNumber() };
  });
}

export async function topModelsByProfit(r: Range) {
  const rows = await db.$queryRaw<{ name: string; units: bigint; revenue: string; profit: string }[]>`
    SELECT vm.name, COUNT(*) AS units, SUM(t.amount)::text AS revenue, SUM(t.amount - COALESCE(t."costAmount",0))::text AS profit
    FROM "Transaction" t JOIN "VehicleModel" vm ON vm.id = t."modelId"
    WHERE ${live} AND t."modelId" IS NOT NULL AND t.date BETWEEN ${r.from} AND ${r.to}
    GROUP BY vm.name ORDER BY SUM(t.amount - COALESCE(t."costAmount",0)) DESC`;
  return rows.map((x) => ({ label: x.name, units: Number(x.units), revenue: D(x.revenue).toNumber(), profit: D(x.profit).toNumber(), margin: D(x.revenue).gt(0) ? D(x.profit).div(x.revenue).times(100).toDecimalPlaces(1).toNumber() : 0 }));
}

export async function salesByMonth(r: Range) {
  const rows = await db.$queryRaw<{ m: Date; n: bigint; total: string }[]>`
    SELECT date_trunc('month', "invoiceDate")::date AS m, COUNT(*) AS n, SUM(total)::text AS total FROM "Invoice"
    WHERE status = 'ISSUED' AND "invoiceDate" BETWEEN ${r.from} AND ${r.to} GROUP BY 1 ORDER BY 1`;
  const months: Date[] = [];
  for (let m = startOfMonth(r.from); m <= r.to; m = addMonthsClamped(m, 1, 1)) months.push(m);
  return months.map((m) => {
    const x = rows.find((y) => toISODate(y.m) === toISODate(m));
    return { label: m.toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }), sales: D(x?.total).toNumber(), units: Number(x?.n ?? 0) };
  });
}

export async function salesByPaymentMode(r: Range) {
  const rows = await db.invoice.groupBy({ by: ["paymentMode"], where: { status: "ISSUED", invoiceDate: { gte: r.from, lte: r.to } }, _count: true, _sum: { total: true } });
  return rows.map((x) => ({ label: x.paymentMode.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), count: x._count, amount: D(x._sum.total).toNumber() }));
}

export async function salesTotals(from: Date, to: Date) {
  const a = await db.invoice.aggregate({ where: { status: "ISSUED", invoiceDate: { gte: from, lte: to } }, _sum: { total: true }, _count: true });
  const vehicles = await db.sale.count({ where: { saleDate: { gte: from, lte: to } } });
  return { total: D(a._sum.total), invoices: a._count, vehicles };
}

export async function stockSummary() {
  const rows = await db.vehicleUnit.groupBy({ by: ["status"], _count: true, _sum: { purchasePrice: true } });
  const inStock = rows.find((r) => r.status === "IN_STOCK");
  const reserved = rows.find((r) => r.status === "RESERVED");
  return { inStock: inStock?._count ?? 0, reserved: reserved?._count ?? 0, stockValue: D(inStock?._sum.purchasePrice).plus(D(reserved?._sum.purchasePrice)) };
}
