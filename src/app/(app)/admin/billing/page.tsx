import Link from "next/link";
import type { InvoiceStatus, Prisma } from "@prisma/client";
import { ReceiptIndianRupee } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { formatDateIN } from "@/lib/core/dates";
import { D, formatINR } from "@/lib/core/money";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Pagination, Select, Stat, Table, Td, Th, buttonClass } from "@/components/ui";

export const metadata = { title: "Billing" };
const PAGE = 25;
const TONE = { DRAFT: "warn", ISSUED: "good", CANCELLED: "bad" } as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; due?: string; page?: string }> }) {
  const user = await requireUser("billing.view");
  const { q = "", status = "", due = "", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const term = q.trim();
  const where: Prisma.InvoiceWhereInput = {
    ...(status ? { status: status as InvoiceStatus } : {}),
    ...(term ? { OR: [{ number: { contains: term, mode: "insensitive" } }, { customer: { name: { contains: term, mode: "insensitive" } } }, { customer: { phone: { contains: term.replace(/\D/g, "") || term } } }, { items: { some: { details: { contains: term, mode: "insensitive" } } } }] } : {}),
  };
  const [rows, count, drafts, monthAgg] = await Promise.all([
    db.invoice.findMany({ where, orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { name: true, phone: true } }, sale: { select: { emiPlan: { select: { id: true } } } } } }),
    db.invoice.count({ where }),
    db.invoice.count({ where: { status: "DRAFT" } }),
    db.$queryRaw<{ n: bigint; total: string | null; due: string | null }[]>`
      SELECT COUNT(*)::bigint n, SUM(total)::text total, SUM(CASE WHEN i.id NOT IN (SELECT s."invoiceId" FROM "Sale" s JOIN "EmiPlan" e ON e."saleId" = s.id) THEN total - "amountPaid" ELSE 0 END)::text due
      FROM "Invoice" i WHERE status = 'ISSUED' AND "invoiceDate" >= date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date`,
  ]);
  const m = monthAgg[0];
  const filtered = due === "1" ? rows.filter((r) => r.status === "ISSUED" && !r.sale?.emiPlan && D(r.total).gt(r.amountPaid)) : rows;
  const qs = (o: Record<string, string | number>) => `/admin/billing?${new URLSearchParams({ q, status, due, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;
  return (
    <>
      <PageHeader title="Billing" description="GST invoices with gapless numbering per financial year. Issued bills are versioned; numbers are never reused."
        actions={<>{can(user.role, "billing.create") && <LinkButton href="/admin/scan/bill" variant="secondary">Scan paper bill</LinkButton>}{can(user.role, "billing.create") && <LinkButton href="/admin/billing/new" variant="accent">New bill</LinkButton>}</>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Invoices this month" value={String(m?.n ?? 0)} />
        <Stat label="Billed this month" value={formatINR(m?.total ?? 0)} />
        <Stat label="Unpaid on this month's non-EMI bills" value={formatINR(m?.due ?? 0)} tone={D(m?.due ?? 0).gt(0) ? "warn" : undefined} sub={drafts ? `${drafts} draft${drafts > 1 ? "s" : ""} waiting to be issued` : undefined} />
      </div>
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Invoice no., customer, mobile or chassis…" aria-label="Search invoices" className="max-w-sm" />
          <Select name="status" defaultValue={status} aria-label="Status" className="w-40">
            <option value="">All statuses</option><option value="DRAFT">Draft</option><option value="ISSUED">Issued</option><option value="CANCELLED">Cancelled</option>
          </Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="due" value="1" defaultChecked={due === "1"} /> Balance due only</label>
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        {filtered.length ? (
          <Table>
            <thead><tr><Th>Invoice</Th><Th>Date</Th><Th>Customer</Th><Th>Payment</Th><Th align="right">Total</Th><Th align="right">Balance</Th><Th>Status</Th></tr></thead>
            <tbody>{filtered.map((r) => {
              const bal = D(r.total).minus(r.amountPaid);
              return (
                <tr key={r.id} className="hover:bg-surface-2/50">
                  <Td><Link href={`/admin/billing/${r.id}`} className="font-mono text-sm font-medium hover:underline">{r.number ?? "Draft"}</Link>{r.version > 1 && <span className="ml-1 text-xs text-ink-3">v{r.version}</span>}</Td>
                  <Td className="text-ink-2">{formatDateIN(r.invoiceDate)}</Td>
                  <Td>{r.customer.name}<span className="block text-xs text-ink-3 num">{r.customer.phone}</span></Td>
                  <Td className="text-ink-2">{r.sale?.emiPlan ? "In-house EMI" : r.paymentMode.replace(/_/g, " ").toLowerCase()}</Td>
                  <Td align="right" className="num">{formatINR(r.total)}</Td>
                  <Td align="right" className="num">{r.status !== "ISSUED" ? "—" : r.sale?.emiPlan ? <Link className="text-ink-2 hover:underline" href={`/admin/emi/${r.sale.emiPlan.id}`}>on EMI</Link> : bal.gt(0) ? <span className="text-warn">{formatINR(bal)}</span> : <span className="text-good">Paid</span>}</Td>
                  <Td><Badge tone={TONE[r.status]}>{r.status.toLowerCase()}</Badge></Td>
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState icon={<ReceiptIndianRupee className="size-5" />} title={term || status ? "No invoice matches" : "No invoices yet"} description="Create a bill from stock, or scan a document to pre-fill one." action={can(user.role, "billing.create") ? <LinkButton href="/admin/billing/new" variant="accent">New bill</LinkButton> : undefined} />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => qs({ page: n })} />
      </Card>
    </>
  );
}
