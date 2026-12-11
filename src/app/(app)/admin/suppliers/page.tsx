import { Plus, Truck } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatDateIN, todayIST, toISODate } from "@/lib/core/dates";
import { D, formatINR, sum } from "@/lib/core/money";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL } from "@/lib/validation";
import { payPurchase, savePurchase, saveSupplier } from "./actions";

export const metadata = { title: "Suppliers & purchases" };

export default async function SuppliersPage() {
  await requireUser("suppliers.manage");
  const [suppliers, purchases] = await Promise.all([
    db.supplier.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { units: true } }, purchases: { select: { total: true, amountPaid: true } } } }),
    db.purchase.findMany({ orderBy: { billDate: "desc" }, take: 40, include: { supplier: { select: { name: true } }, _count: { select: { units: true } } } }),
  ]);
  const payModes = PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI").map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }));
  const payable = sum(suppliers.flatMap((s) => s.purchases.map((p) => D(p.total).minus(p.amountPaid))));
  const supFields = (s?: (typeof suppliers)[number]): FieldSpec[] => [
    ...(s ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: s.id }] : []),
    { name: "name", label: "Name", required: true, defaultValue: s?.name }, { name: "gstin", label: "GSTIN", defaultValue: s?.gstin },
    { name: "contactPerson", label: "Contact person", defaultValue: s?.contactPerson }, { name: "phone", label: "Phone", type: "tel", defaultValue: s?.phone },
    { name: "email", label: "Email", type: "email", defaultValue: s?.email }, { name: "address", label: "Address", type: "textarea", defaultValue: s?.address },
    { name: "notes", label: "Notes", type: "textarea", defaultValue: s?.notes },
  ];
  return (
    <>
      <PageHeader title="Suppliers & purchases" description="OEM/distributor bills, what you owe them, and which vehicles came on each bill."
        actions={<>
          <FormDialog title="Add supplier" trigger="Add supplier" triggerVariant="secondary" triggerClassName={buttonClass("secondary")} fields={supFields()} action={saveSupplier} />
          <FormDialog title="Record purchase bill" trigger="Purchase bill" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} action={savePurchase} fields={[
            { name: "supplierId", label: "Supplier", type: "select", required: true, options: suppliers.map((s) => ({ value: s.id, label: s.name })) },
            { name: "billNo", label: "Bill no.", required: true }, { name: "billDate", label: "Bill date", type: "date", defaultValue: toISODate(todayIST()) },
            { name: "status", label: "Status", type: "select", defaultValue: "RECEIVED", options: [{ value: "ORDERED", label: "Ordered" }, { value: "RECEIVED", label: "Received" }, { value: "PAID", label: "Paid" }] },
            { name: "taxable", label: "Taxable value ₹", inputMode: "decimal", required: true }, { name: "gstAmount", label: "GST ₹ (input credit)", inputMode: "decimal", required: true },
            { name: "amountPaid", label: "Paid now ₹", inputMode: "decimal" }, { name: "paidMode", label: "Paid by", type: "select", defaultValue: "BANK_TRANSFER", options: payModes },
            { name: "notes", label: "Notes", type: "textarea" },
          ]} />
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Suppliers" value={String(suppliers.length)} />
        <Stat label="Payable to suppliers" value={formatINR(payable)} tone={payable.gt(0) ? "warn" : "good"} />
        <Stat label="Bills (last 40 shown)" value={String(purchases.length)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Suppliers" />
          {suppliers.length ? (
            <Table>
              <thead><tr><Th>Supplier</Th><Th align="right">Vehicles</Th><Th align="right">Due</Th><Th /></tr></thead>
              <tbody>{suppliers.map((s) => (
                <tr key={s.id}>
                  <Td><span className="font-medium">{s.name}</span><span className="block text-xs text-ink-3">{s.gstin ?? "No GSTIN"}{s.phone ? ` · ${s.phone}` : ""}</span></Td>
                  <Td align="right">{s._count.units}</Td>
                  <Td align="right" className="num">{formatINR(sum(s.purchases.map((p) => D(p.total).minus(p.amountPaid))))}</Td>
                  <Td><FormDialog title={`Edit ${s.name}`} trigger="Edit" triggerVariant="ghost" fields={supFields(s)} action={saveSupplier} /></Td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <EmptyState icon={<Truck className="size-5" />} title="No suppliers yet" />}
        </Card>
        <Card>
          <CardHeader title="Purchase bills" />
          {purchases.length ? (
            <Table>
              <thead><tr><Th>Bill</Th><Th>Supplier</Th><Th align="right">Units</Th><Th align="right">Total</Th><Th align="right">Due</Th><Th>Status</Th><Th /></tr></thead>
              <tbody>{purchases.map((p) => {
                const due = D(p.total).minus(p.amountPaid);
                return (
                  <tr key={p.id}>
                    <Td><span className="font-mono text-xs">{p.billNo}</span><span className="block text-xs text-ink-3">{formatDateIN(p.billDate)}</span></Td>
                    <Td className="text-ink-2">{p.supplier.name}</Td>
                    <Td align="right">{p._count.units}</Td>
                    <Td align="right" className="num">{formatINR(p.total)}</Td>
                    <Td align="right" className="num">{due.gt(0) ? formatINR(due) : "—"}</Td>
                    <Td><Badge tone={p.status === "PAID" ? "good" : p.status === "ORDERED" ? "info" : "warn"}>{p.status.toLowerCase()}</Badge></Td>
                    <Td>{due.gt(0) && <FormDialog title={`Pay ${p.billNo}`} trigger="Pay" triggerVariant="ghost" action={payPurchase} fields={[
                      { name: "id", label: "", type: "hidden", defaultValue: p.id },
                      { name: "amount", label: "Amount ₹", defaultValue: due.toFixed(2), inputMode: "decimal" },
                      { name: "paidOn", label: "Paid on", type: "date", defaultValue: toISODate(todayIST()) },
                      { name: "mode", label: "Paid by", type: "select", defaultValue: "BANK_TRANSFER", options: payModes },
                      { name: "reference", label: "UTR / cheque no." },
                    ]} />}</Td>
                  </tr>
                );
              })}</tbody>
            </Table>
          ) : <EmptyState icon={<Truck className="size-5" />} title="No purchase bills yet" />}
        </Card>
      </div>
    </>
  );
}
