import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, BookOpen, Landmark, LockKeyhole, Plus, Trash2, Wallet } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { formatDateIN, startOfMonth, todayIST, toISODate } from "@/lib/core/dates";
import { D, formatINR } from "@/lib/core/money";
import { plTotals } from "@/lib/server/queries/analytics";
import { balances, budgetsForMonth, gstByMonth, monthlyNetCash, ownerFlows, payables, receivables, recurringBills } from "@/lib/server/queries/money";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL } from "@/lib/validation";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Td, Th, buttonClass } from "@/components/ui";
import { ActionButton, FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { Chart } from "@/components/admin/chart";
import { payMonthlyBill, removeMonthlyBill, removeMovement, saveBudget, saveMonthlyBill, saveMovement } from "./actions";

export const metadata = { title: "Owner's money" };

const fyStart = (d: Date) => new Date(Date.UTC(d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 3, 1));
const inr = (v: Parameters<typeof formatINR>[0]) => formatINR(v, { decimals: 0 });

function Bar({ pct, tone }: { pct: number; tone: string }) {
  const color = tone === "over" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-good";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

function Ageing({ rows }: { rows: { bucket: string; amount: ReturnType<typeof D> }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
      {rows.map((r, i) => (
        <div key={r.bucket} className="bg-surface px-3 py-2">
          <dt className="text-[11px] text-ink-3">{r.bucket}</dt>
          <dd className={`num text-sm font-semibold ${i >= 2 && r.amount.gt(0) ? "text-bad" : ""}`}>{inr(r.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function MoneyPage() {
  const user = await requireUser("money.view");
  const today = todayIST();
  const month = startOfMonth(today);
  const manage = can(user.role, "money.manage");
  const [bal, recv, pay, budgets, bills, gst, flow, owner, monthPL, closes, movements, openings, expenseCats] = await Promise.all([
    balances(today), receivables(today), payables(today), budgetsForMonth(today), recurringBills(today), gstByMonth(6, today),
    monthlyNetCash(6, today), ownerFlows(fyStart(today), today), plTotals({ from: month, to: today, label: "This month" }),
    db.cashClose.findMany({ orderBy: { date: "desc" }, take: 7 }),
    db.moneyMovement.findMany({ where: { deletedAt: null, sourceType: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 8 }),
    db.moneyMovement.count({ where: { deletedAt: null, kind: "OPENING" } }),
    db.category.findMany({ where: { type: "EXPENSE" }, orderBy: { name: "asc" } }),
  ]);
  const net = bal.total.plus(recv.total).minus(pay.total);
  const monthCloses = await db.cashClose.aggregate({ where: { date: { gte: month } }, _sum: { variance: true }, _count: true });
  const shortThisMonth = D(monthCloses._sum.variance);
  const lastClose = closes[0];
  const daysSinceClose = lastClose ? Math.round((today.getTime() - lastClose.date.getTime()) / 86400000) : null;
  const dueBills = bills.filter((b) => b.active && (b.state === "overdue" || b.state === "due-soon"));
  const payModes = PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI").map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }));
  const catOptions = expenseCats.map((c) => ({ value: c.id, label: c.name }));
  const billFields = (b?: (typeof bills)[number]): FieldSpec[] => [
    ...(b ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: b.id }] : []),
    { name: "name", label: "Bill name", defaultValue: b?.name, placeholder: "Showroom rent", required: true },
    { name: "categoryId", label: "Expense category", type: "select", defaultValue: b?.categoryId, options: catOptions, required: true },
    { name: "amount", label: "Usual amount ₹", inputMode: "decimal", defaultValue: b?.amount.toFixed(2), required: true },
    { name: "dueDay", label: "Due on day of month", inputMode: "numeric", defaultValue: b ? String(b.dueDay) : "5", hint: "31 means the last day of the month" },
    { name: "mode", label: "Usually paid by", type: "select", defaultValue: b?.mode ?? "BANK_TRANSFER", options: payModes },
    { name: "party", label: "Paid to", defaultValue: b?.party, placeholder: "Landlord, MPEB, staff…" },
    ...(b ? [{ name: "active", label: "Active (show in this month's bills)", type: "checkbox" as const, defaultValue: b.active, full: true }] : []),
  ];

  return (
    <>
      <PageHeader eyebrow="Owner" title="Owner's money"
        description="Where your money is today, who owes you, whom you owe, and whether spending is on budget. Cash and bank are worked out from every receipt, expense and supplier payment."
        actions={<>
          <Link href="/admin/money/close" className={buttonClass("secondary")}><LockKeyhole className="size-4" /> Day close</Link>
          <Link href="/admin/money/book" className={buttonClass("secondary")}><BookOpen className="size-4" /> Cash &amp; bank book</Link>
          {manage && <FormDialog title="Add or take out money" trigger="Owner entry" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} action={saveMovement}
            description="For money that is not income or expense: your own capital, personal drawings, cash deposited in or withdrawn from the bank, and each account's opening balance."
            fields={[
              { name: "kind", label: "What happened", type: "select", defaultValue: "CAPITAL", options: [
                { value: "CAPITAL", label: "I added money to the business" }, { value: "DRAWING", label: "I took money for personal use" },
                { value: "TRANSFER", label: "Moved money between cash and bank" }, { value: "OPENING", label: "Opening balance of an account" },
              ], full: true },
              { name: "account", label: "Account (for a transfer: where it left)", type: "select", defaultValue: "BANK", options: [{ value: "CASH", label: "Cash in hand" }, { value: "BANK", label: "Bank" }] },
              { name: "amount", label: "Amount ₹", inputMode: "decimal", required: true, hint: "An opening balance can be negative (overdraft)" },
              { name: "date", label: "Date", type: "date", defaultValue: toISODate(today) },
              { name: "notes", label: "Note", placeholder: "Optional" },
            ]} />}
        </>} />

      {openings < 2 && manage && (
        <div className="mb-4"><Alert tone="info" title="Set your opening balances">
          Add an &ldquo;Opening balance&rdquo; for cash and for bank (Owner entry) dated before your first entry in this app, so the balances below match your drawer and passbook.
        </Alert></div>
      )}
      {(daysSinceClose === null || daysSinceClose > 1) && (
        <div className="mb-4"><Alert tone="warn" title={lastClose ? `Cash not counted since ${formatDateIN(lastClose.date)}` : "Cash has never been counted"}>
          Count the drawer at the end of each day on <Link className="underline" href="/admin/money/close">Day close</Link>. Any shortage shows up the same day instead of at month end.
        </Alert></div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6" aria-label="Position today">
        <Stat label="Cash in hand (book)" value={inr(bal.CASH)} icon={<Wallet className="size-4" />} tone={bal.CASH.isNegative() ? "bad" : undefined} sub={lastClose ? `Last counted ${formatDateIN(lastClose.date)}` : "Never counted"} />
        <Stat label="Bank" value={inr(bal.BANK)} icon={<Landmark className="size-4" />} tone={bal.BANK.isNegative() ? "bad" : undefined} sub="UPI, card, cheque, transfers" />
        <Stat label="Customers owe you" value={inr(recv.total)} icon={<ArrowDownLeft className="size-4" />} sub={`${inr(recv.emiOverdue)} EMI overdue`} tone={recv.emiOverdue.gt(0) ? "warn" : undefined} />
        <Stat label="You owe suppliers" value={inr(pay.total)} icon={<ArrowUpRight className="size-4" />} sub={`${pay.bills.length} unpaid bill${pay.bills.length === 1 ? "" : "s"}`} />
        <Stat label="Net position" value={inr(net)} tone={net.isNegative() ? "bad" : "good"} sub="Cash + bank + owed to you − owed by you" />
        <Stat label="Profit this month" value={inr(monthPL.netProfit)} tone={monthPL.netProfit.isNegative() ? "bad" : "good"} sub={<Link className="underline" href="/admin/finance?preset=month">P&amp;L details</Link>} />
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <CardHeader title="Money in vs money out" description="Real money across cash and bank, by month. Your own capital and drawings are left out." />
          <div className="p-4"><Chart title="Money in vs money out" kind="bar" data={flow} series={[{ key: "inflow", label: "Money in" }, { key: "outflow", label: "Money out" }]} /></div>
        </Card>
        <Card>
          <CardHeader title="Day close" description={monthCloses._count ? `${monthCloses._count} day${monthCloses._count === 1 ? "" : "s"} closed this month · ${shortThisMonth.isZero() ? "no difference" : `${shortThisMonth.isNegative() ? "short" : "excess"} ${inr(shortThisMonth.abs())}`}` : "No days closed this month"}
            action={<Link href="/admin/money/close" className={buttonClass("ghost", "sm")}>Open</Link>} />
          {closes.length ? (
            <ul className="divide-y divide-line">
              {closes.map((c) => (
                <li key={c.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span>{formatDateIN(c.date)}<span className="block text-xs text-ink-3">{c.closedByName ?? "—"}</span></span>
                  {c.variance.isZero() ? <Badge tone="good">Matched</Badge> : <Badge tone={c.variance.isNegative() ? "bad" : "warn"}>{c.variance.isNegative() ? "Short" : "Excess"} {inr(c.variance.abs())}</Badge>}
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No counts yet" description="Close each day to compare the drawer with the book." />}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="Spending vs budget" description={budgets.totalBudget.gt(0) ? `This month: ${inr(budgets.totalSpentBudgeted)} of ${inr(budgets.totalBudget)} budgeted` : "Set a monthly limit for the categories you want to watch"} />
          {budgets.rows.length ? (
            <ul className="divide-y divide-line">
              {budgets.rows.map((r) => (
                <li key={r.categoryId} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm">
                  <span className="font-medium">{r.name}</span>
                  <span className="num text-right">{inr(r.spent)}{r.budget && <span className="text-ink-3"> / {inr(r.budget)}</span>}</span>
                  {r.budget ? <Bar pct={r.pct} tone={r.tone} /> : <span className="text-xs text-ink-3">No budget</span>}
                  <span className="flex items-center justify-end gap-2">
                    {r.tone === "over" && <Badge tone="bad">Over by {inr(r.left.abs())}</Badge>}
                    {r.tone === "warn" && <Badge tone="warn">{r.pct}%</Badge>}
                    {manage && <FormDialog title={`Monthly budget · ${r.name}`} trigger={r.budget ? "Change" : "Set"} triggerVariant="ghost" action={saveBudget}
                      fields={[{ name: "categoryId", label: "", type: "hidden", defaultValue: r.categoryId }, { name: "monthly", label: "Limit per month ₹", inputMode: "decimal", defaultValue: r.budget?.toFixed(0), hint: "Leave empty to remove the budget", full: true }]} />}
                  </span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No spending this month yet" />}
          {manage && <div className="border-t border-line p-3">
            <FormDialog title="Set a monthly budget" trigger="Budget another category" triggerVariant="ghost" action={saveBudget}
              fields={[{ name: "categoryId", label: "Category", type: "select", options: catOptions, full: true }, { name: "monthly", label: "Limit per month ₹", inputMode: "decimal", full: true }]} />
          </div>}
        </Card>

        <Card>
          <CardHeader title="Monthly bills" description={dueBills.length ? `${dueBills.length} due now` : "Rent, salaries, electricity and other fixed bills"}
            action={manage ? <FormDialog title="Add a monthly bill" trigger="Add bill" triggerVariant="ghost" action={saveMonthlyBill} fields={billFields()} /> : undefined} />
          {bills.length ? (
            <ul className="divide-y divide-line">
              {bills.map((b) => (
                <li key={b.id} className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm ${b.active ? "" : "opacity-50"}`}>
                  <span className="min-w-0">
                    <span className="font-medium">{b.name}</span>
                    <span className="block text-xs text-ink-3">{b.category.name} · {inr(b.amount)} · due {formatDateIN(b.due)}{b.party ? ` · ${b.party}` : ""}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {!b.active ? <Badge>Paused</Badge>
                      : b.state === "paid" ? <Badge tone="good">Paid</Badge>
                      : b.state === "overdue" ? <Badge tone="bad">Overdue</Badge>
                      : b.state === "due-soon" ? <Badge tone="warn">Due soon</Badge> : <Badge>Upcoming</Badge>}
                    {b.active && b.state !== "paid" && can(user.role, "finance.edit") && (
                      <FormDialog title={`Pay ${b.name}`} trigger="Pay" triggerVariant="secondary" action={payMonthlyBill}
                        description={`Adds an expense under ${b.category.name}, paid by ${PAYMENT_MODE_LABEL[b.mode].toLowerCase()}. You can edit it later in Income & expenses.`}
                        fields={[
                          { name: "id", label: "", type: "hidden", defaultValue: b.id },
                          { name: "amount", label: "Amount ₹", inputMode: "decimal", defaultValue: b.amount.toFixed(2) },
                          { name: "date", label: "Paid on", type: "date", defaultValue: toISODate(today) },
                          { name: "reference", label: "Reference", placeholder: "UTR, cheque or bill no.", full: true },
                        ]} />
                    )}
                    {manage && <FormDialog title={`Edit ${b.name}`} trigger="Edit" triggerVariant="ghost" action={saveMonthlyBill} fields={billFields(b)} />}
                    {manage && <ActionButton variant="ghost" action={removeMonthlyBill.bind(null, b.id)} confirmText={`Remove the monthly bill "${b.name}"? Past payments stay in expenses.`}><Trash2 className="size-4" aria-label="Remove" /></ActionButton>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No monthly bills yet" description="Add rent, salaries and other fixed bills to see what is due each month." />}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="Who owes you" description={`${inr(recv.billTotal)} on bills${recv.financer.gt(0) ? ` (${inr(recv.financer)} awaiting financer payout)` : ""} · ${inr(recv.emiTotal)} on ${recv.emiPlans} EMI plan${recv.emiPlans === 1 ? "" : "s"}`}
            action={<Link href="/admin/emi" className={buttonClass("ghost", "sm")}>EMI book</Link>} />
          <div className="space-y-3 p-4">
            <p className="text-xs font-medium text-ink-3">Unpaid bill balances by age</p>
            <Ageing rows={recv.ageing} />
          </div>
          {recv.bills.length ? (
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><Th>Bill</Th><Th>Customer</Th><Th align="right">Days</Th><Th align="right">Due</Th></tr></thead>
              <tbody>{recv.bills.slice(0, 8).map((b) => (
                <tr key={b.id}>
                  <Td><Link className="font-mono text-xs underline-offset-2 hover:underline" href={`/admin/billing/${b.id}`}>{b.number}</Link>{b.mode === "FINANCE" && <Badge tone="info" className="ml-1.5">Financer</Badge>}</Td>
                  <Td><Link className="hover:underline" href={`/admin/customers/${b.customerId}`}>{b.customer}</Link></Td>
                  <Td align="right" className={b.days > 60 ? "text-bad" : "text-ink-2"}>{b.days}</Td>
                  <Td align="right">{inr(b.due)}</Td>
                </tr>
              ))}</tbody></table></div>
          ) : <p className="px-4 pb-4 text-sm text-ink-3">No unpaid bill balances.</p>}
        </Card>

        <Card>
          <CardHeader title="What you owe" description="Unpaid supplier bills, oldest first" action={<Link href="/admin/suppliers" className={buttonClass("ghost", "sm")}>Suppliers</Link>} />
          <div className="space-y-3 p-4">
            <p className="text-xs font-medium text-ink-3">By age of bill</p>
            <Ageing rows={pay.ageing} />
          </div>
          {pay.bills.length ? (
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><Th>Bill</Th><Th>Supplier</Th><Th align="right">Days</Th><Th align="right">Due</Th></tr></thead>
              <tbody>{pay.bills.slice(0, 8).map((b) => (
                <tr key={b.id}><Td className="font-mono text-xs">{b.billNo}</Td><Td>{b.supplier}</Td><Td align="right" className={b.days > 60 ? "text-bad" : "text-ink-2"}>{b.days}</Td><Td align="right">{inr(b.due)}</Td></tr>
              ))}</tbody></table></div>
          ) : <p className="px-4 pb-4 text-sm text-ink-3">Nothing owed to suppliers.</p>}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="GST estimate" description="Tax on your bills minus tax on purchase bills. A planning figure only: your CA files the return." />
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><Th>Month</Th><Th align="right">On sales</Th><Th align="right">On purchases</Th><Th align="right">To pay</Th></tr></thead>
            <tbody>{gst.map((g) => (
              <tr key={g.label}><Td>{g.label}</Td><Td align="right">{inr(g.output)}</Td><Td align="right">{inr(g.input)}</Td>
                <Td align="right" className={g.credit ? "text-good" : "font-semibold"}>{g.credit ? `Credit ${inr(g.net.abs())}` : inr(g.net)}</Td></tr>
            ))}</tbody></table></div>
        </Card>

        <Card>
          <CardHeader title="Capital, drawings and transfers" description={`This financial year: added ${inr(owner.capital)}, taken out ${inr(owner.drawings)}. Drawings are not business expenses, so they do not reduce profit.`} />
          {movements.length ? (
            <ul className="divide-y divide-line">
              {movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate">{m.notes}</span><span className="text-xs text-ink-3">{formatDateIN(m.date)} · {m.kind === "TRANSFER" ? `${m.account.toLowerCase()} → ${m.toAccount?.toLowerCase()}` : m.account.toLowerCase()}</span></span>
                  <span className="flex items-center gap-1">
                    <span className={`num ${m.kind === "DRAWING" || (m.kind === "OPENING" && m.amount.isNegative()) ? "text-bad" : m.kind === "TRANSFER" ? "text-ink-2" : "text-good"}`}>{m.kind === "DRAWING" ? "−" : m.kind === "TRANSFER" ? "⇄ " : "+"}{inr(m.amount.abs())}</span>
                    {manage && <ActionButton variant="ghost" action={removeMovement.bind(null, m.id)} confirmText="Delete this entry? Balances will be recalculated."><Trash2 className="size-4" aria-label="Delete" /></ActionButton>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No owner entries yet" description="Record capital you put in and money you take out, so your profit and your cash both stay honest." />}
        </Card>
      </div>
    </>
  );
}
