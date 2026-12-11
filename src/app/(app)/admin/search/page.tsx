import Link from "next/link";
import { Search } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { blindIndex } from "@/lib/server/crypto";
import { isValidAadhaar, isValidPAN } from "@/lib/core/ids";
import { formatDateIN } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Search" };

/** One box for everything: customers (incl. exact Aadhaar/PAN via blind index), vehicles by any number, invoices, leads. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const { q = "" } = await searchParams;
  const term = q.trim().slice(0, 60);
  if (term.length < 2) return <><PageHeader title="Search" /><EmptyState icon={<Search className="size-5" />} title="Type at least 2 characters" description="Name, mobile, chassis/motor/battery number, invoice number, registration number, or an exact Aadhaar/PAN." /></>;
  const up = term.toUpperCase();
  const digits = term.replace(/\D/g, "");
  const [customers, units, invoices, leads] = await Promise.all([
    can(user.role, "customers.view") ? db.customer.findMany({ where: { OR: [{ name: { contains: term, mode: "insensitive" } }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []), ...(isValidAadhaar(digits) ? [{ aadhaarHash: blindIndex(digits) }] : []), ...(isValidPAN(up) ? [{ panHash: blindIndex(up) }] : [])] }, take: 10, select: { id: true, name: true, phone: true, city: true } }) : [],
    can(user.role, "inventory.view") ? db.vehicleUnit.findMany({ where: { OR: [{ chassisNo: { contains: up } }, { motorNo: { contains: up } }, { batteryNo: { contains: up } }, { chargerNo: { contains: up } }, { sale: { registrationNo: { contains: up } } }] }, take: 10, include: { model: { select: { name: true } }, sale: { select: { customer: { select: { id: true, name: true } }, registrationNo: true } } } }) : [],
    can(user.role, "billing.view") ? db.invoice.findMany({ where: { OR: [{ number: { contains: term, mode: "insensitive" } }, { customer: { name: { contains: term, mode: "insensitive" } } }] }, take: 10, orderBy: { invoiceDate: "desc" }, include: { customer: { select: { name: true } } } }) : [],
    can(user.role, "leads.manage") ? db.lead.findMany({ where: { OR: [{ name: { contains: term, mode: "insensitive" } }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] }, take: 10, select: { id: true, name: true, phone: true, status: true } }) : [],
  ]);
  const none = !customers.length && !units.length && !invoices.length && !leads.length;
  return (
    <>
      <PageHeader title={`Results for “${term}”`} />
      {none ? <EmptyState icon={<Search className="size-5" />} title="Nothing found" description="Try a mobile number or the last digits of a chassis number." /> : (
        <div className="grid gap-6 lg:grid-cols-2">
          {customers.length > 0 && <Card><CardHeader title="Customers" /><ul className="divide-y divide-line">{customers.map((c) => <li key={c.id} className="px-5 py-3"><Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link> <span className="text-sm text-ink-2 num">{c.phone}{c.city ? ` · ${c.city}` : ""}</span></li>)}</ul></Card>}
          {units.length > 0 && <Card><CardHeader title="Vehicles" /><ul className="divide-y divide-line">{units.map((u) => <li key={u.id} className="px-5 py-3 text-sm"><span className="font-medium">{u.model.name}</span> <span className="font-mono text-xs">{u.chassisNo}</span> · {u.status.toLowerCase().replace("_", " ")}{u.sale && <> · <Link className="hover:underline" href={`/admin/customers/${u.sale.customer.id}`}>{u.sale.customer.name}</Link>{u.sale.registrationNo ? ` · ${u.sale.registrationNo}` : ""}</>}</li>)}</ul></Card>}
          {invoices.length > 0 && <Card><CardHeader title="Invoices" /><ul className="divide-y divide-line">{invoices.map((i) => <li key={i.id} className="px-5 py-3 text-sm"><Link href={`/admin/billing/${i.id}`} className="font-mono hover:underline">{i.number ?? "Draft"}</Link> · {i.customer.name} · {formatDateIN(i.invoiceDate)} · {formatINR(i.total)}</li>)}</ul></Card>}
          {leads.length > 0 && <Card><CardHeader title="Leads" /><ul className="divide-y divide-line">{leads.map((l) => <li key={l.id} className="px-5 py-3 text-sm"><Link href={`/admin/leads?view=all&q=${l.phone}`} className="font-medium hover:underline">{l.name}</Link> <span className="num text-ink-2">{l.phone}</span> · {l.status.toLowerCase()}</li>)}</ul></Card>}
        </div>
      )}
    </>
  );
}
