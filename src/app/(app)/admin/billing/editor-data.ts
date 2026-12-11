import "server-only";
import { db } from "@/lib/server/db";
import { todayIST, toISODate } from "@/lib/core/dates";
import type { EditorInitial, EditorLine } from "@/components/admin/bill-editor";
import type { LineKind } from "@/lib/core/gst";

export async function editorContext() {
  const [agency, templates, staff] = await Promise.all([
    db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } }),
    db.invoiceTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { agencyStateCode: agency.stateCode, templates, staff };
}

export async function blankInitial(customerId?: string, agencyStateCode = "23"): Promise<EditorInitial> {
  const c = customerId ? await db.customer.findUnique({ where: { id: customerId }, select: { id: true, name: true, phone: true, city: true, stateCode: true } }) : null;
  return {
    customer: c, invoiceDate: toISODate(todayIST()), placeOfSupply: c?.stateCode ?? agencyStateCode, pricesIncludeGst: true, paymentMode: "CASH",
    notes: "", templateId: "", items: [], sale: {}, emi: null, initialPayment: { amount: "", mode: "CASH", reference: "" },
  };
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function initialFromInvoice(id: string): Promise<EditorInitial | null> {
  const inv = await db.invoice.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } }, customer: true, sale: { include: { emiPlan: true } } } });
  if (!inv || inv.status === "CANCELLED") return null;
  const meta = (inv.meta ?? {}) as { sale?: Record<string, unknown>; emi?: Record<string, unknown> | null; initialPayment?: Record<string, unknown> | null };
  const items: EditorLine[] = inv.items.map((i) => ({
    kind: i.kind as LineKind, description: i.description, details: i.details ?? "", hsn: i.hsn ?? "", qty: i.qty.toFixed(0) === i.qty.toFixed(2).replace(/\.00$/, "") ? i.qty.toFixed(0) : i.qty.toFixed(2),
    rate: i.rate.toFixed(2).replace(/\.00$/, ""), discount: i.discount.isZero() ? "" : i.discount.toFixed(2).replace(/\.00$/, ""), gstRate: i.gstRate.toFixed(0), unitId: i.unitId ?? "",
  }));
  const sale = Object.fromEntries(Object.entries(meta.sale ?? {}).map(([k, v]) => [k, str(v)]));
  return {
    id: inv.id, status: inv.status as "DRAFT" | "ISSUED", number: inv.number,
    customer: { id: inv.customer.id, name: inv.customer.name, phone: inv.customer.phone, city: inv.customer.city, stateCode: inv.customer.stateCode },
    invoiceDate: toISODate(inv.invoiceDate), placeOfSupply: inv.placeOfSupply, pricesIncludeGst: inv.pricesIncludeGst,
    paymentMode: inv.paymentMode, notes: inv.notes ?? "", templateId: inv.templateId ?? "", items, sale,
    emi: meta.emi ? Object.fromEntries(Object.entries(meta.emi).map(([k, v]) => [k, str(v)])) : null,
    initialPayment: { amount: str(meta.initialPayment?.amount), mode: str(meta.initialPayment?.mode) || "CASH", reference: str(meta.initialPayment?.reference) },
    hasEmiPlan: !!inv.sale?.emiPlan,
  };
}
