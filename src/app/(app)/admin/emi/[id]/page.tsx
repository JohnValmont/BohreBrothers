import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { outstandingOf } from "@/lib/server/services/emi";
import { formatDateIN, todayIST } from "@/lib/core/dates";
import { D, formatINR, sum } from "@/lib/core/money";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";
import { Badge, Card, CardHeader, PageHeader, Stat, Table, Td, Th } from "@/components/ui";
import { EmiActions } from "./emi-actions";

export const metadata = { title: "EMI plan" };
const LATE = { NONE: "No late fee", FIXED: "₹{v} per late instalment", PERCENT_OF_DUE: "{v}% of overdue amount", PER_DAY: "₹{v} per day late" } as const;

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("emi.view");
  const { id } = await params;
  const plan = await db.emiPlan.findUnique({
    where: { id },
    include: { customer: true, installments: { orderBy: { number: "asc" } }, payments: { orderBy: { paidOn: "desc" } }, sale: { include: { unit: { include: { model: true } }, invoice: { select: { id: true, number: true } } } } },
  });
  if (!plan) notFound();
  const asOf = todayIST();
  const open = plan.installments.filter((i) => i.status === "PENDING" || i.status === "PARTIAL");
  const overdue = open.filter((i) => i.dueDate < asOf);
  const overdueAmt = sum(overdue.map((i) => outstandingOf(i, plan, asOf).total));
  const outstanding = sum(open.map((i) => outstandingOf(i, plan, asOf).total));
  const paidCount = plan.installments.filter((i) => i.status === "PAID").length;
  const collected = sum(plan.payments.filter((p) => p.kind !== "DOWN_PAYMENT").map((p) => p.amount));
  const next = open[0];
  const active = plan.status === "ACTIVE" || plan.status === "DEFAULTED";
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/emi?tab=plans" className="hover:underline">EMI plans</Link>}
        title={plan.customer.name}
        description={<>{plan.sale?.unit.model.name ?? "Vehicle"}{plan.sale?.unit.chassisNo ? <span className="font-mono text-xs"> · {plan.sale.unit.chassisNo}</span> : null} · {plan.sale?.invoice?.number ? <Link className="hover:underline" href={`/admin/billing/${plan.sale.invoice.id}`}>{plan.sale.invoice.number}</Link> : null} · <Badge tone={plan.status === "ACTIVE" ? "info" : plan.status === "DEFAULTED" ? "bad" : "good"}>{plan.status.toLowerCase()}</Badge></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="EMI" value={formatINR(plan.emiAmount)} sub={`${plan.tenureMonths} months · ${plan.annualRate.toString()}% ${plan.method === "FLAT" ? "flat" : "reducing"}`} />
        <Stat label="Paid instalments" value={`${paidCount} / ${plan.tenureMonths}`} sub={`collected ${formatINR(collected)}`} />
        <Stat label="Overdue now" value={formatINR(overdueAmt)} sub={overdue.length ? `${overdue.length} instalment(s), incl. late fees` : "Nothing overdue"} tone={overdue.length ? "bad" : "good"} />
        <Stat label="Outstanding" value={formatINR(outstanding)} sub={next ? `next due ${formatDateIN(next.dueDate)}` : "Fully paid"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="Schedule" description={`Financed ${formatINR(plan.principal)} after down payment ${formatINR(plan.downPayment)} · total interest ${formatINR(plan.totalInterest)} · ${LATE[plan.lateFeeType].replace("{v}", plan.lateFeeValue.toFixed(0))}, ${plan.graceDays} grace days`} />
          <Table>
            <thead><tr><Th>#</Th><Th>Due</Th><Th align="right">Principal</Th><Th align="right">Interest</Th><Th align="right">EMI</Th><Th align="right">Late fee</Th><Th align="right">Paid</Th><Th>Status</Th></tr></thead>
            <tbody>{plan.installments.map((i) => {
              const paid = D(i.paidPrincipal).plus(i.paidInterest).plus(i.lateFeePaid);
              const o = outstandingOf(i, plan, asOf);
              const late = (i.status === "PENDING" || i.status === "PARTIAL") && i.dueDate < asOf;
              return (
                <tr key={i.id} className={late ? "bg-bad/5" : undefined}>
                  <Td>{i.number}</Td>
                  <Td>{formatDateIN(i.dueDate)}</Td>
                  <Td align="right" className="num">{formatINR(i.principal)}</Td>
                  <Td align="right" className="num">{formatINR(i.interest)}</Td>
                  <Td align="right" className="num">{formatINR(i.amount)}</Td>
                  <Td align="right" className="num">{D(i.lateFeeCharged).gt(0) || o.fee.gt(0) ? formatINR(D(i.lateFeePaid).plus(o.fee.gt(0) ? o.fee : 0)) : "—"}</Td>
                  <Td align="right" className="num">{paid.gt(0) ? formatINR(paid) : "—"}</Td>
                  <Td><Badge tone={i.status === "PAID" ? "good" : late ? "bad" : i.status === "PARTIAL" ? "warn" : "neutral"}>{late ? "overdue" : i.status.toLowerCase()}</Badge></Td>
                </tr>
              );
            })}</tbody>
          </Table>
        </Card>
        <div className="space-y-6">
          {active && <EmiActions planId={plan.id} phone={plan.customer.phone} name={plan.customer.name} suggested={(overdue.length ? overdueAmt : next ? outstandingOf(next, plan, asOf).total : D(0)).toFixed(0)}
            canPay={can(user.role, "payments.record")} canForeclose={can(user.role, "emi.manage")} nextDue={next ? formatDateIN(next.dueDate) : null} />}
          <Card>
            <CardHeader title="Receipts" />
            {plan.payments.length ? (
              <ul className="divide-y divide-line">{plan.payments.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                  <div><a href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noreferrer" className="font-mono text-xs hover:underline">{p.receiptNo}</a><span className="block text-xs text-ink-3">{formatDateIN(p.paidOn)} · {PAYMENT_MODE_LABEL[p.mode]} · {p.kind.toLowerCase().replace("_", " ")}</span></div>
                  <span className="num font-medium">{formatINR(p.amount)}</span>
                </li>
              ))}</ul>
            ) : <p className="p-5 text-sm text-ink-3">No EMI payments yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
