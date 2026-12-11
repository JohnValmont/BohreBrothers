import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { loadInvoiceDoc } from "@/lib/server/queries/invoice";
import { formatDateIN, formatDateTimeIN } from "@/lib/core/dates";
import { D, formatINR } from "@/lib/core/money";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { InvoiceView } from "@/components/invoice-view";
import { InvoiceActions } from "./invoice-actions";

export const metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("billing.view");
  const { id } = await params;
  const [loaded, inv] = await Promise.all([
    loadInvoiceDoc(id),
    db.invoice.findUnique({ where: { id }, include: { customer: true, payments: { orderBy: { paidOn: "asc" } }, versions: { orderBy: { version: "desc" } }, sale: { include: { emiPlan: { select: { id: true } } } } } }),
  ]);
  if (!loaded || !inv) notFound();
  const { doc, template } = loaded;
  const balance = D(inv.total).minus(inv.amountPaid);
  const agency = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const shareText = `Namaste ${inv.customer.name}, your invoice ${doc.number} from ${agency.name} for ${formatINR(inv.total)} dated ${doc.date}.${balance.gt(0) && !inv.sale?.emiPlan ? ` Balance due: ${formatINR(balance)}.` : ""} Thank you!`;
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/billing" className="hover:underline">Billing</Link>}
        title={<span className="font-mono">{doc.number}</span>}
        description={<>{inv.customer.name} · {doc.date} · <Badge tone={inv.status === "ISSUED" ? "good" : inv.status === "DRAFT" ? "warn" : "bad"}>{inv.status.toLowerCase()}</Badge>{inv.version > 1 && <span className="ml-2 text-ink-3">version {inv.version}</span>}</>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="overflow-x-auto rounded-2xl border border-line bg-white p-2 shadow-sm"><InvoiceView doc={doc} t={template} /></div>
        <div className="space-y-6">
          <InvoiceActions id={inv.id} status={inv.status} number={doc.number} phone={inv.customer.phone} email={inv.customer.email} shareText={shareText}
            balance={inv.status === "ISSUED" && !inv.sale?.emiPlan ? balance.toFixed(2) : "0"} emiPlanId={inv.sale?.emiPlan?.id ?? null}
            perms={{ issue: can(user.role, "billing.issue"), edit: can(user.role, inv.status === "DRAFT" ? "billing.create" : "billing.issue"), cancel: can(user.role, "billing.cancel"), pay: can(user.role, "payments.record") }} />
          <Card>
            <CardHeader title="Payments" description={inv.sale?.emiPlan ? "EMI instalments are recorded on the EMI plan." : undefined} />
            {inv.payments.length ? (
              <ul className="divide-y divide-line">{inv.payments.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                  <div><a href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noreferrer" className="font-mono text-xs hover:underline">{p.receiptNo}</a><span className="block text-xs text-ink-3">{formatDateIN(p.paidOn)} · {PAYMENT_MODE_LABEL[p.mode]}{p.kind === "DOWN_PAYMENT" ? " · down payment" : ""}</span></div>
                  <span className="num font-medium">{formatINR(p.amount)}</span>
                </li>
              ))}</ul>
            ) : <p className="p-5 text-sm text-ink-3">No payments recorded.</p>}
          </Card>
          <Card>
            <CardHeader title="Version history" description="Every change to an issued bill is kept." />
            {inv.versions.length ? (
              <ol className="divide-y divide-line">{inv.versions.map((v) => (
                <li key={v.id} className="px-5 py-3 text-sm"><span className="font-medium">v{v.version}</span> · {v.reason}<span className="block text-xs text-ink-3">{v.changedBy} · {formatDateTimeIN(v.createdAt)}</span></li>
              ))}</ol>
            ) : <p className="p-5 text-sm text-ink-3">Draft — history starts when the bill is issued.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
