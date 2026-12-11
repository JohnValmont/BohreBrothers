import Link from "next/link";
import { Prisma } from "@prisma/client";
import { History, Paperclip, Lock } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { expenseBreakdown, incomeBreakdown, monthlyCashFlow, monthlyPL, parseRange, plTotals, topModelsByProfit } from "@/lib/server/queries/analytics";
import { formatDateIN, toISODate } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader, Pagination, Select, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { Chart } from "@/components/admin/chart";
import { RangeFilter } from "@/components/admin/range-filter";
import { DeleteTxn, TxnDialog } from "./txn-form";

export const metadata = { title: "Income & expenses" };
const PAGE = 25;

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser("finance.view");
  const sp = await searchParams;
  const range = parseRange(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.TransactionWhereInput = {
    deletedAt: null, date: { gte: range.from, lte: range.to },
    ...(sp.type === "INCOME" || sp.type === "EXPENSE" ? { type: sp.type } : {}),
    ...(sp.category ? { categoryId: sp.category } : {}),
    ...(sp.q ? { OR: [{ party: { contains: sp.q, mode: "insensitive" } }, { notes: { contains: sp.q, mode: "insensitive" } }, { reference: { contains: sp.q, mode: "insensitive" } }] } : {}),
  };
  const [categories, rows, count, totals, pl, cash, exp, inc, models] = await Promise.all([
    db.category.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
    db.transaction.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE, take: PAGE, include: { category: true, _count: { select: { attachments: true } } } }),
    db.transaction.count({ where }),
    plTotals(range), monthlyPL(range), monthlyCashFlow(range), expenseBreakdown(range), incomeBreakdown(range), topModelsByProfit(range),
  ]);
  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams({ ...sp, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });
    return `/admin/finance?${p}`;
  };
  const exportQs = new URLSearchParams({ from: toISODate(range.from), to: toISODate(range.to), ...(sp.type ? { type: sp.type } : {}) });
  const canEdit = can(user.role, "finance.edit");
  const canDelete = can(user.role, "finance.delete");
  const cats = categories.map((c) => ({ id: c.id, name: c.name, type: c.type }));

  return (
    <>
      <PageHeader title="Income & expenses" description="Manual entries plus everything posted automatically from bills and EMI receipts. Profit is measured after the cost of vehicles sold."
        actions={<>
          {can(user.role, "reports.export") && <>
            <a className={buttonClass("secondary")} href={`/api/export/finance?${exportQs}&format=xlsx`}>Excel</a>
            <a className={buttonClass("secondary")} href={`/api/export/finance?${exportQs}&format=pdf`}>P&amp;L PDF</a>
          </>}
          {canEdit && <TxnDialog categories={cats} defaultOpen={sp.new === "1"} />}
        </>} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-2">Showing <strong>{range.label}</strong></p>
        <RangeFilter from={toISODate(range.from)} to={toISODate(range.to)} />
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Totals">
        <Stat label="Income" value={formatINR(totals.income, { decimals: 0 })} />
        <Stat label="Cost of vehicles sold" value={formatINR(totals.cogs, { decimals: 0 })} />
        <Stat label="Gross profit" value={formatINR(totals.grossProfit, { decimals: 0 })} />
        <Stat label="Operating expenses" value={formatINR(totals.expense, { decimals: 0 })} />
        <Stat label="Net profit" value={formatINR(totals.netProfit, { decimals: 0 })} tone={totals.netProfit.isNegative() ? "bad" : "good"} />
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2"><CardHeader title="Monthly profit & loss" description="Income vs cost of vehicles + operating expenses" />
          <div className="p-4"><Chart title="Monthly P&L" kind="bar" data={pl} series={[{ key: "income", label: "Income" }, { key: "cogs", label: "Cost of vehicles" }, { key: "opex", label: "Operating expenses" }]} /></div></Card>
        <Card><CardHeader title="Expense breakdown" />
          <div className="p-4"><Chart title="Expense breakdown" kind="pie" data={exp} series={[{ key: "amount", label: "Amount" }]} /></div></Card>
        <Card className="xl:col-span-2"><CardHeader title="Income vs expense trend" />
          <div className="p-4"><Chart title="Income vs expense trend" kind="line" data={pl} series={[{ key: "income", label: "Income" }, { key: "expense", label: "Expense (incl. vehicle cost)" }]} /></div></Card>
        <Card><CardHeader title="Income by source" />
          <div className="p-4"><Chart title="Income by source" kind="pie" data={inc} series={[{ key: "amount", label: "Amount" }]} /></div></Card>
        <Card className="xl:col-span-2"><CardHeader title="Cash flow" description="Cumulative cash position: receipts minus expenses and stock purchases. Goes negative while stock and EMI receivables build up." />
          <div className="p-4"><Chart title="Cash flow" kind="area" data={cash} series={[{ key: "cumulative", label: "Cumulative net cash" }]} colorOffset={2} /></div></Card>
        <Card><CardHeader title="Top models by profit" />
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><Th>Model</Th><Th align="right">Units</Th><Th align="right">Profit</Th><Th align="right">Margin</Th></tr></thead>
            <tbody>{models.map((m) => <tr key={m.label}><Td>{m.label}</Td><Td align="right">{m.units}</Td><Td align="right">{formatINR(m.profit, { decimals: 0 })}</Td><Td align="right">{m.margin}%</Td></tr>)}</tbody></table></div></Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Entries" description={`${count} in this period`} />
        <form className="flex flex-wrap gap-2 border-b border-line p-4" role="search">
          {Object.entries(sp).filter(([k]) => ["preset", "from", "to"].includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Input name="q" defaultValue={sp.q} placeholder="Search party, notes, reference" className="max-w-xs" aria-label="Search entries" />
          <Select name="type" defaultValue={sp.type ?? ""} className="w-36" aria-label="Type"><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></Select>
          <Select name="category" defaultValue={sp.category ?? ""} className="w-52" aria-label="Category"><option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.type === "INCOME" ? "↑" : "↓"} {c.name}</option>)}</Select>
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Date</Th><Th>Category</Th><Th>Party / notes</Th><Th>Mode</Th><Th align="right">Amount</Th><Th align="right"><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-surface-2/50">
                  <Td className="whitespace-nowrap text-ink-2">{formatDateIN(t.date)}</Td>
                  <Td><Badge tone={t.type === "INCOME" ? "good" : "bad"}>{t.type === "INCOME" ? "In" : "Out"}</Badge> <span className="ml-1">{t.category.name}</span></Td>
                  <Td className="max-w-xs">
                    <p className="truncate">{t.party ?? "—"}{t.reference && <span className="ml-1 font-mono text-xs text-ink-3">{t.reference}</span>}</p>
                    {t.notes && <p className="truncate text-xs text-ink-3">{t.notes}</p>}
                  </Td>
                  <Td className="text-ink-2">{PAYMENT_MODE_LABEL[t.mode]}</Td>
                  <Td align="right" className={t.type === "INCOME" ? "text-good" : "text-ink"}>{t.type === "INCOME" ? "+" : "−"}{formatINR(t.amount)}</Td>
                  <Td align="right">
                    <div className="flex items-center justify-end gap-0.5">
                      {t._count.attachments > 0 && <Link href={`/admin/documents?txn=${t.id}`} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2" aria-label="Attachments"><Paperclip className="size-4" /></Link>}
                      <Link href={`/admin/audit?entity=Transaction&id=${t.id}`} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="History"><History className="size-4" /></Link>
                      {t.sourceType ? <span className="rounded-md p-1.5 text-ink-3" title="Posted automatically from a bill or receipt"><Lock className="size-4" aria-label="Automatic entry" /></span> : <>
                        {canEdit && <TxnDialog trigger="icon" categories={cats} initial={{ id: t.id, type: t.type, categoryId: t.categoryId, amount: t.amount.toFixed(2), date: toISODate(t.date), mode: t.mode, party: t.party, reference: t.reference, notes: t.notes }} />}
                        {canDelete && <DeleteTxn id={t.id} />}
                      </>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState title="No entries match" description="Try a wider date range or clear the filters." />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(p) => qs({ page: p })} />
      </Card>
    </>
  );
}
