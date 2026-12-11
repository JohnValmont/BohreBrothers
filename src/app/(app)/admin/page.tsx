import Link from "next/link";
import { Bike, CalendarClock, AlertTriangle, IndianRupee, TrendingUp, Receipt } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { collectionsSummary } from "@/lib/server/services/emi";
import { expenseBreakdown, monthlyCashFlow, monthlyPL, parseRange, plTotals, previousRange, salesByMonth, salesTotals, stockSummary, topModelsByProfit } from "@/lib/server/queries/analytics";
import { addMonthsClamped, endOfMonth, formatDateIN, startOfMonth, todayIST, toISODate } from "@/lib/core/dates";
import { D, formatINR, formatINRCompact } from "@/lib/core/money";
import { Card, CardHeader, LinkButton, PageHeader, Stat, Alert, Badge } from "@/components/ui";
import { Chart } from "@/components/admin/chart";
import { RangeFilter } from "@/components/admin/range-filter";

export const metadata = { title: "Dashboard" };

function delta(cur: D, prev: D) {
  if (prev.isZero()) return null;
  const pct = cur.minus(prev).div(prev.abs()).times(100).toDecimalPlaces(0);
  return { pct: pct.toNumber(), up: pct.gte(0) };
}
type D = ReturnType<typeof D>;

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  if (!can(user.role, "dashboard.view")) {
    return (
      <>
        <PageHeader title={`Namaste, ${user.name.split(" ")[0]}`} description="Here is what you can work on today." />
        {sp.denied && <div className="mb-4"><Alert tone="warn" title="Access restricted">Your role does not include that section. Ask the owner if you need it.</Alert></div>}
        <div className="grid gap-4 sm:grid-cols-3">
          <LinkButton href="/admin/leads" variant="secondary" size="lg">Leads & follow-ups</LinkButton>
          <LinkButton href="/admin/billing/new" variant="secondary" size="lg">New bill</LinkButton>
          <LinkButton href="/admin/service" variant="secondary" size="lg">Service bay</LinkButton>
        </div>
      </>
    );
  }
  const today = todayIST();
  const range = parseRange(sp);
  const prev = previousRange(range);
  const mStart = startOfMonth(today);
  const lastMStart = startOfMonth(addMonthsClamped(today, -1, 1));
  const lastMSameDay = (() => { const d = addMonthsClamped(today, -1); return d > endOfMonth(lastMStart) ? endOfMonth(lastMStart) : d; })();

  const [todaySales, monthSales, lastMonthSales, stock, coll, monthPL, lastMonthPL, rangePL, prevPL, pl, cash, expenses, models, sales, recent] = await Promise.all([
    salesTotals(today, today), salesTotals(mStart, today), salesTotals(lastMStart, lastMSameDay), stockSummary(), collectionsSummary(today, 7),
    plTotals({ from: mStart, to: today, label: "" }), plTotals({ from: lastMStart, to: lastMSameDay, label: "" }),
    plTotals(range), plTotals(prev), monthlyPL(range), monthlyCashFlow(range), expenseBreakdown(range), topModelsByProfit(range), salesByMonth(range),
    db.invoice.findMany({ where: { status: "ISSUED" }, orderBy: { issuedAt: "desc" }, take: 6, select: { id: true, number: true, total: true, invoiceDate: true, billTo: true, paymentMode: true } }),
  ]);
  const ms = delta(monthSales.total, lastMonthSales.total);
  const mp = delta(monthPL.netProfit, lastMonthPL.netProfit);
  const rp = delta(rangePL.netProfit, prevPL.netProfit);

  return (
    <>
      <PageHeader eyebrow={formatDateIN(today)} title={`Namaste, ${user.name.split(" ")[0]}`} description="Today's position across sales, stock, collections and profit."
        actions={<><LinkButton href="/admin/billing/new" variant="accent">New bill</LinkButton><LinkButton href="/admin/finance?new=1" variant="secondary">Add expense</LinkButton></>} />
      {sp.denied && <div className="mb-4"><Alert tone="warn" title="Access restricted">Your role does not include that section.</Alert></div>}

      <section aria-label="Key figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Stat label="Today's sales" value={formatINRCompact(todaySales.total)} sub={`${todaySales.vehicles} vehicle${todaySales.vehicles === 1 ? "" : "s"} · ${todaySales.invoices} bills`} icon={<Receipt className="size-4" />} />
        <Stat label="Sales this month" value={formatINRCompact(monthSales.total)} sub={<>{monthSales.vehicles} vehicles{ms && <span className={ms.up ? "text-good" : "text-bad"}> · {ms.up ? "▲" : "▼"} {Math.abs(ms.pct)}% vs last month</span>}</>} icon={<TrendingUp className="size-4" />} />
        <Stat label="Vehicles in stock" value={stock.inStock} sub={`${stock.reserved} reserved · ${formatINRCompact(stock.stockValue)} at cost`} icon={<Bike className="size-4" />} />
        <Stat label="Collections due (7 days)" value={formatINRCompact(coll.dueTodayAmount.plus(coll.upcomingAmount))} sub={`${coll.dueToday.length} due today · ${coll.upcoming.length} upcoming`} icon={<CalendarClock className="size-4" />} />
        <Stat label="Overdue EMI" value={formatINRCompact(coll.overdueAmount)} tone={coll.overdue.length ? "bad" : undefined} sub={`${coll.overdue.length} instalments · ${coll.defaulters.length} defaulters`} icon={<AlertTriangle className="size-4" />} />
        <Stat label="Net profit this month" value={formatINRCompact(monthPL.netProfit)} tone={monthPL.netProfit.isNegative() ? "bad" : "good"} sub={mp ? <span className={mp.up ? "text-good" : "text-bad"}>{mp.up ? "▲" : "▼"} {Math.abs(mp.pct)}% vs same days last month</span> : "after cost of vehicles and expenses"} icon={<IndianRupee className="size-4" />} />
      </section>

      <div className="mt-8 mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold">Performance · {range.label}</h2>
          <p className="text-xs text-ink-3">Net profit {formatINR(rangePL.netProfit, { decimals: 0 })}{rp && <> · <span className={rp.up ? "text-good" : "text-bad"}>{rp.up ? "▲" : "▼"} {Math.abs(rp.pct)}%</span> vs previous period ({formatINR(prevPL.netProfit, { decimals: 0 })})</>}</p>
        </div>
        <RangeFilter from={toISODate(range.from)} to={toISODate(range.to)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader title="Sales by month" description="Issued invoice value incl. GST" />
          <div className="p-4"><Chart title="Sales by month" kind="bar" data={sales} series={[{ key: "sales", label: "Sales" }]} /></div></Card>
        <Card><CardHeader title="Where the money goes" description="Expenses by category" />
          <div className="p-4"><Chart title="Expense breakdown" kind="pie" data={expenses} series={[{ key: "amount", label: "Amount" }]} /></div></Card>
        <Card className="xl:col-span-2"><CardHeader title="Income vs expense" description="Expense includes cost of vehicles sold" />
          <div className="p-4"><Chart title="Income vs expense" kind="line" data={pl} series={[{ key: "income", label: "Income" }, { key: "expense", label: "Expense" }]} /></div></Card>
        <Card><CardHeader title="Top models by profit" description="Margin on taxable value" />
          <div className="p-4"><Chart title="Top models by profit" kind="bar" data={models.slice(0, 6)} series={[{ key: "profit", label: "Profit" }]} colorOffset={2} /></div></Card>
        <Card className="xl:col-span-2"><CardHeader title="Cash flow" description="Money received vs paid out (cash basis)" />
          <div className="p-4"><Chart title="Cash flow" kind="area" data={cash} series={[{ key: "inflow", label: "Cash in" }, { key: "outflow", label: "Cash out" }]} /></div></Card>
        <Card><CardHeader title="Monthly profit" />
          <div className="p-4"><Chart title="Monthly profit" kind="bar" data={pl} series={[{ key: "profit", label: "Net profit" }]} colorOffset={2} /></div></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Overdue & due today" action={<Link href="/admin/emi" className="text-sm font-medium text-brand hover:underline">Collections →</Link>} />
          <ul className="divide-y divide-line">
            {[...coll.dueToday, ...coll.overdue].slice(0, 7).map((i) => (
              <li key={i.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <Link href={`/admin/emi/${i.planId}`} className="hover:underline"><span className="font-medium">{i.plan.customer.name}</span> <span className="text-ink-3">· EMI {i.number}</span></Link>
                <span className="flex items-center gap-2"><span className="num">{formatINR(D(i.amount).minus(i.paidPrincipal).minus(i.paidInterest), { decimals: 0 })}</span>
                  {i.dueDate < today ? <Badge tone="bad">{Math.round((today.getTime() - i.dueDate.getTime()) / 86400000)}d late</Badge> : <Badge tone="warn">Today</Badge>}</span>
              </li>
            ))}
            {!coll.dueToday.length && !coll.overdue.length && <li className="px-5 py-8 text-center text-sm text-ink-3">Nothing overdue. 🎉</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Latest bills" action={<Link href="/admin/billing" className="text-sm font-medium text-brand hover:underline">All bills →</Link>} />
          <ul className="divide-y divide-line">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <Link href={`/admin/billing/${r.id}`} className="hover:underline"><span className="font-mono text-xs text-ink-3">{r.number}</span> <span className="font-medium">{(r.billTo as { name: string }).name}</span></Link>
                <span className="num font-medium">{formatINR(r.total, { decimals: 0 })}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
