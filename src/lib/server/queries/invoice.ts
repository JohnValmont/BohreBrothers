import "server-only";
import { db } from "../db";
import { computeInvoice } from "@/lib/core/gst";
import { formatDateIN } from "@/lib/core/dates";
import { amountInWords, D } from "@/lib/core/money";
import { parseTemplate } from "@/lib/invoice-template";
import { stateLabel, type InvoiceDoc } from "@/lib/invoice-doc";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";

export async function loadInvoiceDoc(id: string): Promise<{ doc: InvoiceDoc; template: ReturnType<typeof parseTemplate> } | null> {
  const inv = await db.invoice.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } }, customer: true, template: true, sale: { include: { emiPlan: true } } } });
  if (!inv) return null;
  const agency = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const tpl = inv.template ?? (await db.invoiceTemplate.findFirst({ where: { isDefault: true } }));
  const totals = computeInvoice(
    inv.items.map((i) => ({ kind: i.kind, description: i.description, hsn: i.hsn, qty: i.qty, rate: i.rate, discount: i.discount, gstRate: i.gstRate })),
    { inclusive: inv.pricesIncludeGst, interState: inv.interState },
  );
  const billTo = (inv.status === "DRAFT"
    ? { name: inv.customer.name, phone: inv.customer.phone, email: inv.customer.email, address: [inv.customer.addressLine, inv.customer.city, inv.customer.state, inv.customer.pincode].filter(Boolean).join(", "), gstin: inv.customer.gstin, stateCode: inv.customer.stateCode }
    : inv.billTo) as InvoiceDoc["billTo"];
  const plan = inv.sale?.emiPlan;
  const doc: InvoiceDoc = {
    agency: {
      legalName: agency.legalName, addressLines: [[agency.addressLine1, agency.addressLine2].filter(Boolean).join(", "), `${agency.city} – ${agency.pincode}, ${agency.stateName}`],
      gstin: agency.gstin, pan: agency.pan, phone: agency.phone, email: agency.email, stateCode: agency.stateCode, stateName: agency.stateName,
      bankName: agency.bankName, bankAccount: agency.bankAccount, bankIfsc: agency.bankIfsc, upiId: agency.upiId,
    },
    title: parseTemplate(tpl?.config).title,
    number: inv.number ?? "DRAFT", status: inv.status, date: formatDateIN(inv.invoiceDate), version: inv.version,
    billTo, placeOfSupply: stateLabel(inv.placeOfSupply), interState: inv.interState, pricesIncludeGst: inv.pricesIncludeGst,
    lines: inv.items.map((i) => ({ kind: i.kind, description: i.description, details: i.details, hsn: i.hsn, qty: i.qty.toFixed(2), rate: i.rate.toFixed(2), discount: i.discount.toFixed(2), gstRate: i.gstRate.toFixed(2), taxable: i.taxable.toFixed(2), cgst: i.cgst.toFixed(2), sgst: i.sgst.toFixed(2), igst: i.igst.toFixed(2), total: i.total.toFixed(2) })),
    totals: {
      subtotal: inv.subtotal.toFixed(2), discountTotal: inv.discountTotal.toFixed(2), cgst: inv.cgst.toFixed(2), sgst: inv.sgst.toFixed(2), igst: inv.igst.toFixed(2),
      nonTaxable: inv.nonTaxable.toFixed(2), roundOff: inv.roundOff.toFixed(2), total: inv.total.toFixed(2), amountPaid: inv.amountPaid.toFixed(2),
      balance: plan ? D(inv.total).minus(inv.amountPaid).toFixed(2) : D(inv.total).minus(inv.amountPaid).toFixed(2),
    },
    gstSummary: totals.gstSummary.map((g) => ({ hsn: g.hsn, rate: D(g.rate).toFixed(2), taxable: g.taxable.toFixed(2), cgst: g.cgst.toFixed(2), sgst: g.sgst.toFixed(2), igst: g.igst.toFixed(2) })),
    amountInWords: amountInWords(inv.total), paymentMode: PAYMENT_MODE_LABEL[inv.paymentMode],
    emi: plan ? { downPayment: plan.downPayment.toFixed(2), emi: plan.emiAmount.toFixed(2), tenure: plan.tenureMonths, rate: plan.annualRate.toString(), method: plan.method === "FLAT" ? "Flat" : "Reducing", firstDue: formatDateIN(plan.startDate) } : null,
    notes: inv.notes, cancelReason: inv.cancelReason,
  };
  return { doc, template: parseTemplate(tpl?.config) };
}
