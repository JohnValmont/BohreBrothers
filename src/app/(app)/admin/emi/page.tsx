import Link from "next/link";
import type { EmiStatus, Prisma } from "@prisma/client";
import { CalendarClock } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { collectionsSummary, outstandingOf, type InstallmentRow } from "@/lib/server/services/emi";
import { daysBetween, formatDateIN, todayIST } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader, Pagination, Select, Stat, Table, Td, Th, buttonClass } from "@/components/ui";

export const metadata = { title: "EMI & collections" };
const TABS = [["overdue", "Overdue"], ["today", "Due today"], ["upcoming", "Next 7 days"], ["defaulters", "Defaulters"], ["plans", "All plans"]] as const;
const PAGE = 25;

function waText(name: string, amount: string, due: Date, overdue: boolean) {
  return overdue
    ? `Namaste ${name}, your EMI of ${amount} was due on ${formatDateIN(due)} and is still pending. Please pay at the earliest to avoid further late fees. — Bohre Brothers EV`
    : `Namaste ${name}, a reminder that your EMI of ${amount} is due on ${formatDateIN(due)}. You can pay by UPI or at the showroom. — Bohre Brothers EV`;
}

export default async function EmiPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; status?: string; page?: string }> }) {
  const user = await requireUser("emi.view");
  const { tab = "overdue", q = "", status = "", page: p } = await searchParams;
  const asOf = todayIST();
  const s = await collectionsSummary(asOf, 7);
  const page = Math.max(1, Number(p) || 1);

  const list: InstallmentRow[] = tab === "today" ? s.dueToday : tab === "upcoming" ? s.upcoming : s.overdue;
  let plans: Awaited<ReturnType<typeof loadPlans>> | null = null;
  if (tab === "plans") plans = await loadPlans(q, status, page);

  return (
    <>
      <PageHeader title="EMI & collections" description="In-house finance: who owes what, what is late, and what is coming up."
        actions={can(user.role, "reports.export") ? <a href="/api/export/emi?format=xlsx" className={buttonClass("secondary")}>Excel</a> : undefined} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Overdue" value={formatINR(s.overdueAmount)} sub={`${s.overdue.length} instalments`} tone={s.overdue.length ? "bad" : undefined} />
        <Stat label="Due today" value={formatINR(s.dueTodayAmount)} sub={`${s.dueToday.length} instalments`} tone={s.dueToday.length ? "warn" : undefined} />
        <Stat label="Next 7 days" value={formatINR(s.upcomingAmount)} sub={`${s.upcoming.length} instalments`} />
        <Stat label="Outstanding on book" value={formatINR(s.outstandingTotal)} sub={`principal ${formatINR(s.outstandingPrincipal)}`} />
        <Stat label="Collection rate" value={`${s.collectionRate.toString()}%`} sub="of everything due so far" tone={s.collectionRate.lt(90) ? "warn" : "good"} />
      </div>
      <nav className="mb-4 flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1" aria-label="Collections views">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/emi?tab=${k}`} aria-current={tab === k ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-surface font-medium shadow-sm" : "text-ink-2 hover:text-ink"}`}>
            {label}{k === "defaulters" && s.defaulters.length ? ` (${s.defaulters.length})` : ""}
          </Link>
        ))}
      </nav>
      <Card>
        {tab === "defaulters" ? (
          s.defaulters.length ? (
            <Table>
              <thead><tr><Th>Customer</Th><Th align="right">Instalments overdue</Th><Th>Oldest due</Th><Th align="right">Amount</Th><Th>Contact</Th></tr></thead>
              <tbody>{s.defaulters.sort((a, b) => b.amount.cmp(a.amount)).map((d) => (
                <tr key={d.plan.id}>
                  <Td><Link href={`/admin/emi/${d.plan.id}`} className="font-medium hover:underline">{d.plan.customer.name}</Link></Td>
                  <Td align="right">{d.count}</Td>
                  <Td>{formatDateIN(d.oldest)} <span className="text-xs text-bad">({daysBetween(d.oldest, asOf)} days)</span></Td>
                  <Td align="right" className="num text-bad">{formatINR(d.amount)}</Td>
                  <Td><a className="text-sm text-brand hover:underline" href={`tel:+91${d.plan.customer.phone}`}>{d.plan.customer.phone}</a></Td>
                </tr>))}</tbody>
            </Table>
          ) : <EmptyState icon={<CalendarClock className="size-5" />} title="No defaulters" description="Plans with 2+ missed instalments or anything over 60 days late show here." />
        ) : tab === "plans" && plans ? (
          <>
            <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
              <input type="hidden" name="tab" value="plans" />
              <Input name="q" defaultValue={q} placeholder="Customer name or mobile…" aria-label="Search plans" className="max-w-sm" />
              <Select name="status" defaultValue={status} aria-label="Status" className="w-40">
                <option value="">All</option><option value="ACTIVE">Active</option><option value="CLOSED">Closed</option><option value="FORECLOSED">Foreclosed</option><option value="DEFAULTED">Defaulted</option>
              </Select>
              <button className={buttonClass("secondary")}>Filter</button>
            </form>
            {plans.rows.length ? (
              <Table>
                <thead><tr><Th>Customer</Th><Th>Vehicle</Th><Th align="right">EMI</Th><Th align="right">Paid</Th><Th>Status</Th></tr></thead>
                <tbody>{plans.rows.map((pl) => {
                  const paid = pl.installments.filter((i) => i.status === "PAID").length;
                  return (
                    <tr key={pl.id}>
                      <Td><Link href={`/admin/emi/${pl.id}`} className="font-medium hover:underline">{pl.customer.name}</Link><span className="block text-xs text-ink-3 num">{pl.customer.phone}</span></Td>
                      <Td className="text-ink-2">{pl.sale?.unit.model.name ?? "—"}</Td>
                      <Td align="right" className="num">{formatINR(pl.emiAmount)} × {pl.tenureMonths}</Td>
                      <Td align="right">{paid}/{pl.tenureMonths}</Td>
                      <Td><Badge tone={pl.status === "ACTIVE" ? "info" : pl.status === "DEFAULTED" ? "bad" : "good"}>{pl.status.toLowerCase()}</Badge></Td>
                    </tr>
                  );
                })}</tbody>
              </Table>
            ) : <EmptyState title="No plans match" />}
            <Pagination page={page} pages={Math.ceil(plans.count / PAGE)} hrefFor={(n) => `/admin/emi?tab=plans&q=${encodeURIComponent(q)}&status=${status}&page=${n}`} />
          </>
        ) : list.length ? (
          <>
            <CardHeader title={TABS.find(([k]) => k === tab)?.[1] ?? ""} description="WhatsApp opens a pre-written reminder for the customer; nothing is sent until you press send." />
            <Table>
              <thead><tr><Th>Customer</Th><Th>Instalment</Th><Th>Due</Th><Th align="right">EMI due</Th><Th align="right">Late fee</Th><Th align="right">Total</Th><Th>Remind</Th></tr></thead>
              <tbody>{list.map((i) => {
                const o = outstandingOf(i, i.plan, asOf);
                const late = i.dueDate < asOf;
                return (
                  <tr key={i.id}>
                    <Td><Link href={`/admin/emi/${i.planId}`} className="font-medium hover:underline">{i.plan.customer.name}</Link><span className="block text-xs text-ink-3 num">{i.plan.customer.phone}</span></Td>
                    <Td>#{i.number} of {i.plan.tenureMonths}{i.status === "PARTIAL" && <Badge tone="warn" className="ml-2">part paid</Badge>}</Td>
                    <Td>{formatDateIN(i.dueDate)}{late && <span className="block text-xs text-bad">{daysBetween(i.dueDate, asOf)} days late</span>}</Td>
                    <Td align="right" className="num">{formatINR(o.emi)}</Td>
                    <Td align="right" className="num">{o.fee.gt(0) ? formatINR(o.fee) : "—"}</Td>
                    <Td align="right" className="num font-medium">{formatINR(o.total)}</Td>
                    <Td><a target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline" href={`https://wa.me/91${i.plan.customer.phone}?text=${encodeURIComponent(waText(i.plan.customer.name, formatINR(o.total), i.dueDate, late))}`}>WhatsApp</a></Td>
                  </tr>
                );
              })}</tbody>
            </Table>
          </>
        ) : <EmptyState icon={<CalendarClock className="size-5" />} title="Nothing here" description={tab === "overdue" ? "No overdue instalments. Good work." : "No instalments in this window."} />}
      </Card>
    </>
  );
}

async function loadPlans(q: string, status: string, page: number) {
  const where: Prisma.EmiPlanWhereInput = {
    ...(status ? { status: status as EmiStatus } : {}),
    ...(q.trim() ? { customer: { OR: [{ name: { contains: q.trim(), mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || q } }] } } : {}),
  };
  const [rows, count] = await Promise.all([
    db.emiPlan.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { name: true, phone: true } }, installments: { select: { status: true } }, sale: { select: { unit: { select: { model: { select: { name: true } } } } } } } }),
    db.emiPlan.count({ where }),
  ]);
  return { rows, count };
}
