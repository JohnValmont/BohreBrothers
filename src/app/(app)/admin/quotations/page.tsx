import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatDateIN, todayIST } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { Badge, Card, EmptyState, PageHeader, Pagination, Table, Td, Th, buttonClass } from "@/components/ui";
import { FormDialog } from "@/components/admin/form-dialog";
import { createQuotation } from "./actions";

export const metadata = { title: "Quotations" };
const PAGE = 30;

export default async function QuotationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireUser("quotations.manage");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const asOf = todayIST();
  const [rows, count, models] = await Promise.all([
    db.quotation.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { id: true } } } }),
    db.quotation.count(),
    db.vehicleModel.findMany({ where: { published: true }, orderBy: { sortOrder: "asc" }, include: { variants: true } }),
  ]);
  const vehicleOptions = models.flatMap((m) => [{ value: m.id, label: `${m.name} — ${formatINR(m.basePrice)}` }, ...m.variants.map((v) => ({ value: `${m.id}:${v.id}`, label: `${m.name} ${v.name} — ${formatINR(v.price)}` }))]);
  return (
    <>
      <PageHeader title="Quotations" description="Price quotes for walk-ins and phone enquiries, as a PDF the customer can keep. Numbered QT/FY/0001."
        actions={<FormDialog title="New quotation" trigger="New quotation" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} action={createQuotation} submitLabel="Create"
          onDone={undefined} fields={[
            { name: "name", label: "Customer name", required: true }, { name: "phone", label: "Mobile", type: "tel", required: true, inputMode: "tel" },
            { name: "vehicle", label: "Model / variant", type: "select", full: true, options: vehicleOptions }, { name: "color", label: "Colour" },
            { name: "discount", label: "Discount ₹", inputMode: "decimal" },
            { name: "insurance", label: "Insurance estimate ₹", inputMode: "decimal", defaultValue: "5200" }, { name: "rto", label: "RTO estimate ₹ (skipped for low-speed)", inputMode: "decimal", defaultValue: "1150" },
            { name: "helmet", label: "Add helmet (₹1,299)", type: "checkbox", defaultValue: true }, { name: "charger", label: "Add extra charger (₹4,500)", type: "checkbox" },
            { name: "warranty", label: "Add extended warranty (₹2,500)", type: "checkbox" }, { name: "validDays", label: "Valid for (days)", defaultValue: "15", inputMode: "numeric" },
            { name: "notes", label: "Notes / offer details", type: "textarea" },
          ]} />} />
      <Card>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Quotation</Th><Th>Customer</Th><Th>Items</Th><Th align="right">Total</Th><Th>Valid until</Th><Th /></tr></thead>
            <tbody>{rows.map((q) => {
              const items = q.items as { description: string }[];
              const expired = q.validUntil < asOf;
              return (
                <tr key={q.id}>
                  <Td><a href={`/api/quotations/${q.id}/pdf`} target="_blank" rel="noreferrer" className="font-mono text-sm hover:underline">{q.number}</a><span className="block text-xs text-ink-3">{formatDateIN(q.createdAt)}</span></Td>
                  <Td>{q.customer ? <Link href={`/admin/customers/${q.customer.id}`} className="font-medium hover:underline">{q.name}</Link> : <span className="font-medium">{q.name}</span>}<span className="block text-xs text-ink-3 num">{q.phone}</span></Td>
                  <Td className="max-w-xs text-sm text-ink-2">{items.map((i) => i.description).join(", ")}</Td>
                  <Td align="right" className="num">{formatINR(q.total)}</Td>
                  <Td>{expired ? <Badge tone="neutral">expired</Badge> : formatDateIN(q.validUntil)}</Td>
                  <Td><div className="flex gap-2 text-sm">
                    <a href={`/api/quotations/${q.id}/pdf?download=1`} className="text-brand hover:underline">PDF</a>
                    <a target="_blank" rel="noreferrer" className="text-brand hover:underline" href={`https://wa.me/91${q.phone}?text=${encodeURIComponent(`Namaste ${q.name}, here is your quotation ${q.number} from Bohre Brothers EV: ${items.map((i) => i.description).join(", ")} — total ${formatINR(q.total)}, valid till ${formatDateIN(q.validUntil)}.`)}`}>WhatsApp</a>
                    <Link href={q.customer ? `/admin/billing/new?customer=${q.customer.id}` : `/admin/customers/new?name=${encodeURIComponent(q.name)}&phone=${q.phone}&next=${encodeURIComponent("/admin/billing/new")}`} className="text-ink-2 hover:underline">Bill</Link>
                  </div></Td>
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState icon={<ClipboardList className="size-5" />} title="No quotations yet" />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/quotations?page=${n}`} />
      </Card>
    </>
  );
}
