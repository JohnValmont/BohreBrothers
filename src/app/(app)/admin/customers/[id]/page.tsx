import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Phone, MessageCircle, Pencil } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { formatDateIN, formatDateTimeIN, toISODate } from "@/lib/core/dates";
import { D, formatINR } from "@/lib/core/money";
import { maskAadhaar, maskPAN } from "@/lib/core/ids";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";
import { Badge, Card, CardHeader, LinkButton, PageHeader, buttonClass } from "@/components/ui";
import { CustomerForm } from "@/components/admin/customer-form";
import { DocUpload, NoteForm, RevealKyc } from "@/components/admin/customer-widgets";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const user = await requireUser("customers.view");
  const { id } = await params;
  const { edit } = await searchParams;
  const c = await db.customer.findUnique({
    where: { id },
    include: {
      sales: { include: { unit: { include: { model: true } }, invoice: true }, orderBy: { saleDate: "desc" } },
      invoices: { orderBy: { invoiceDate: "desc" } },
      payments: { orderBy: { paidOn: "desc" } },
      emiPlans: { include: { installments: true } },
      service: { include: { unit: { include: { model: true } } }, orderBy: { serviceDate: "desc" } },
      customerNotes: { orderBy: { createdAt: "desc" } },
      documents: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!c) notFound();
  const refs = (Array.isArray(c.references) ? c.references : []) as { name: string; phone: string; relation: string }[];

  if (edit && can(user.role, "customers.edit")) {
    return (
      <>
        <PageHeader title={`Edit ${c.name}`} actions={<LinkButton href={`/admin/customers/${c.id}`} variant="secondary">Cancel</LinkButton>} />
        <CustomerForm initial={{
          id: c.id, name: c.name, phone: c.phone, altPhone: c.altPhone ?? "", email: c.email ?? "", addressLine: c.addressLine ?? "", city: c.city ?? "", stateCode: c.stateCode ?? "23",
          pincode: c.pincode ?? "", dob: c.dob ? toISODate(c.dob) : "", gstin: c.gstin ?? "", nomineeName: c.nomineeName ?? "", nomineeRelation: c.nomineeRelation ?? "", nomineePhone: c.nomineePhone ?? "",
          ref1Name: refs[0]?.name, ref1Phone: refs[0]?.phone, ref1Relation: refs[0]?.relation, ref2Name: refs[1]?.name, ref2Phone: refs[1]?.phone, ref2Relation: refs[1]?.relation, notes: c.notes ?? "",
          aadhaarLast4: c.aadhaarLast4 ?? undefined, panLast4: c.panLast4 ?? undefined,
        }} />
      </>
    );
  }

  type Ev = { at: Date; kind: string; title: string; detail?: string; href?: string; tone: "brand" | "good" | "warn" | "info" | "neutral" };
  const events: Ev[] = [
    ...c.sales.map((s) => ({ at: s.saleDate, kind: "Purchase", title: `Bought ${s.unit.model.name} (${s.unit.color})`, detail: `Chassis ${s.unit.chassisNo}`, href: s.invoiceId ? `/admin/billing/${s.invoiceId}` : undefined, tone: "brand" as const })),
    ...c.payments.map((p) => ({ at: p.paidOn, kind: "Payment", title: `${formatINR(p.amount)} received · ${PAYMENT_MODE_LABEL[p.mode]}`, detail: `${p.receiptNo} · ${p.kind.replace("_", " ").toLowerCase()}`, href: `/api/payments/${p.id}/receipt`, tone: "good" as const })),
    ...c.service.map((s) => ({ at: s.serviceDate, kind: "Service", title: `${s.type.replace("_", " ").toLowerCase()} service · ${s.unit.model.name}`, detail: [s.workDone, s.batteryHealthPct ? `Battery health ${s.batteryHealthPct}%` : null].filter(Boolean).join(" · "), tone: "info" as const })),
    ...c.customerNotes.map((n) => ({ at: n.createdAt, kind: "Note", title: n.body, detail: `${n.authorName} · ${formatDateTimeIN(n.createdAt)}`, tone: "neutral" as const })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const emiOutstanding = c.emiPlans.filter((p) => p.status === "ACTIVE" || p.status === "DEFAULTED").reduce((a, p) => a.plus(p.installments.reduce((x, i) => x.plus(D(i.principal).minus(i.paidPrincipal)).plus(D(i.interest).minus(i.paidInterest)), D(0))), D(0));
  const totalBought = c.invoices.filter((i) => i.status === "ISSUED").reduce((a, i) => a.plus(i.total), D(0));

  return (
    <>
      <PageHeader eyebrow="Customer" title={c.name} description={[c.addressLine, c.city, c.state, c.pincode].filter(Boolean).join(", ") || undefined}
        actions={<>
          <a href={`tel:+91${c.phone}`} className={buttonClass("secondary")}><Phone className="size-4" /> {c.phone}</a>
          <a href={`https://wa.me/91${c.phone}`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}><MessageCircle className="size-4" /> WhatsApp</a>
          {can(user.role, "customers.edit") && <LinkButton href={`/admin/customers/${c.id}?edit=1`} variant="secondary"><Pencil className="size-4" /> Edit</LinkButton>}
          {can(user.role, "billing.create") && <LinkButton href={`/admin/billing/new?customer=${c.id}`} variant="accent">New bill</LinkButton>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-xs text-ink-3">Total purchases</dt><dd className="num font-display text-xl font-semibold">{formatINR(totalBought, { decimals: 0 })}</dd></div>
              <div><dt className="text-xs text-ink-3">EMI outstanding</dt><dd className={`num font-display text-xl font-semibold ${emiOutstanding.gt(0) ? "text-warn" : ""}`}>{formatINR(emiOutstanding, { decimals: 0 })}</dd></div>
              <div><dt className="text-xs text-ink-3">Email</dt><dd>{c.email ?? "—"}</dd></div>
              <div><dt className="text-xs text-ink-3">Date of birth</dt><dd>{formatDateIN(c.dob)}</dd></div>
              <div><dt className="text-xs text-ink-3">Aadhaar</dt><dd className="font-mono">{maskAadhaar(c.aadhaarLast4)}</dd></div>
              <div><dt className="text-xs text-ink-3">PAN</dt><dd className="font-mono">{maskPAN(c.panLast4)}</dd></div>
              {c.gstin && <div className="col-span-2"><dt className="text-xs text-ink-3">GSTIN</dt><dd className="font-mono">{c.gstin}</dd></div>}
            </dl>
            {can(user.role, "kyc.reveal") && (c.aadhaarEnc || c.panEnc) && <RevealKyc id={c.id} />}
          </Card>
          <Card>
            <CardHeader title="Nominee & references" />
            <div className="space-y-2 p-5 text-sm">
              <p><span className="text-ink-3">Nominee:</span> {c.nomineeName ? `${c.nomineeName} (${c.nomineeRelation ?? "—"}) ${c.nomineePhone ?? ""}` : "—"}</p>
              {refs.map((r, i) => <p key={i}><span className="text-ink-3">Reference {i + 1}:</span> {r.name} · {r.relation} · {r.phone}</p>)}
              {c.notes && <p className="whitespace-pre-wrap text-ink-2">{c.notes}</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Vehicles & EMI" />
            <ul className="divide-y divide-line">
              {c.sales.map((s) => {
                const plan = c.emiPlans.find((p) => p.saleId === s.id);
                return (
                  <li key={s.id} className="px-5 py-3 text-sm">
                    <p className="font-medium">{s.unit.model.name} · {s.unit.color} {s.registrationNo && <span className="ml-1 font-mono text-xs">{s.registrationNo}</span>}</p>
                    <p className="font-mono text-xs text-ink-3">{s.unit.chassisNo}</p>
                    <p className="mt-1 flex flex-wrap gap-2 text-xs">
                      {s.invoice && <Link className="text-brand hover:underline" href={`/admin/billing/${s.invoice.id}`}>{s.invoice.number}</Link>}
                      {plan && <Link className="text-brand hover:underline" href={`/admin/emi/${plan.id}`}>EMI plan · {plan.status.toLowerCase()}</Link>}
                      <span className="text-ink-3">Warranty to {formatDateIN(s.warrantyEnd)}</span>
                    </p>
                  </li>
                );
              })}
              {!c.sales.length && <li className="px-5 py-6 text-center text-sm text-ink-3">No vehicles yet.</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title="KYC & documents" description="Encrypted at rest; opened only by signed-in staff." />
            <div className="space-y-3 p-5">
              <ul className="space-y-1.5 text-sm">
                {c.documents.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2">
                    <a href={`/api/files/${d.id}`} target="_blank" className="flex min-w-0 items-center gap-2 hover:underline"><FileText className="size-4 shrink-0 text-ink-3" /><span className="truncate">{d.title}</span></a>
                    <Badge>{d.category.replace("_", " ")}</Badge>
                  </li>
                ))}
                {!c.documents.length && <li className="text-ink-3">No documents uploaded.</li>}
              </ul>
              {can(user.role, "customers.edit") && <DocUpload customerId={c.id} />}
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Timeline" description="Purchases, payments, EMI, service and notes" />
          <div className="p-5">
            {can(user.role, "customers.edit") && <NoteForm customerId={c.id} />}
            <ol className="relative mt-5 space-y-4 border-l border-line pl-5">
              {events.map((e, i) => (
                <li key={i} className="relative">
                  <span className={`absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-surface ${{ brand: "bg-brand", good: "bg-good", warn: "bg-warn", info: "bg-info", neutral: "bg-ink-3" }[e.tone]}`} aria-hidden />
                  <p className="text-xs text-ink-3">{formatDateIN(e.at)} · {e.kind}</p>
                  <p className="text-sm font-medium">{e.href ? <a href={e.href} className="hover:underline">{e.title}</a> : e.title}</p>
                  {e.detail && <p className="text-xs text-ink-2">{e.detail}</p>}
                </li>
              ))}
              {!events.length && <li className="text-sm text-ink-3">Nothing yet.</li>}
            </ol>
          </div>
        </Card>
      </div>
    </>
  );
}
