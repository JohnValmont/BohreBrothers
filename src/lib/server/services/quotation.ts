import "server-only";
import { db } from "../db";
import { computeInvoice, isInterState, type LineInput } from "@/lib/core/gst";
import { formatDateIN } from "@/lib/core/dates";
import { amountInWords, D, type MoneyInput } from "@/lib/core/money";
import { parseTemplate } from "@/lib/invoice-template";
import { stateLabel, type InvoiceDoc } from "@/lib/invoice-doc";

export type QuoteItem = { kind?: LineInput["kind"]; description: string; details?: string; hsn?: string; qty: string; rate: string; discount?: string; gstRate: string };

export function quoteTotals(items: QuoteItem[]) {
  return computeInvoice(items.map((i) => ({ kind: i.kind ?? (i.gstRate === "0" ? "INSURANCE" : "ACCESSORY"), description: i.description, details: i.details, hsn: i.hsn, qty: i.qty, rate: i.rate, discount: i.discount ?? "0", gstRate: i.gstRate })), { inclusive: true, interState: false });
}

/** A quotation rendered with the same document model as an invoice, so it shares the PDF template. */
export async function loadQuotationDoc(id: string) {
  const q = await db.quotation.findUnique({ where: { id } });
  if (!q) return null;
  const agency = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const tpl = await db.invoiceTemplate.findFirst({ where: { isDefault: true } });
  const t = computeInvoice(((q.items as QuoteItem[]) ?? []).map((i) => ({ kind: i.kind ?? (i.gstRate === "0" ? "INSURANCE" : "ACCESSORY"), description: i.description, details: i.details, hsn: i.hsn, qty: i.qty, rate: i.rate, discount: i.discount ?? "0", gstRate: i.gstRate })), { inclusive: true, interState: isInterState(agency.stateCode, agency.stateCode) });
  const f = (x: MoneyInput) => D(x).toFixed(2);
  const doc: InvoiceDoc = {
    agency: { legalName: agency.legalName, addressLines: [[agency.addressLine1, agency.addressLine2].filter(Boolean).join(", "), `${agency.city} – ${agency.pincode}, ${agency.stateName}`], gstin: agency.gstin, pan: agency.pan, phone: agency.phone, email: agency.email, stateCode: agency.stateCode, stateName: agency.stateName, bankName: agency.bankName, bankAccount: agency.bankAccount, bankIfsc: agency.bankIfsc, upiId: agency.upiId },
    title: "QUOTATION", number: q.number, status: "ISSUED", date: formatDateIN(q.createdAt), version: 1,
    billTo: { name: q.name, phone: q.phone, address: "" }, placeOfSupply: stateLabel(agency.stateCode), interState: false, pricesIncludeGst: true,
    lines: t.lines.map((l) => ({ kind: l.kind, description: l.description, details: l.details, hsn: l.hsn, qty: f(l.qty), rate: f(l.rate), discount: f(l.discount), gstRate: f(l.gstRate), taxable: f(l.taxable), cgst: f(l.cgst), sgst: f(l.sgst), igst: f(l.igst), total: f(l.total) })),
    totals: { subtotal: f(t.subtotal), discountTotal: f(t.discountTotal), cgst: f(t.cgst), sgst: f(t.sgst), igst: f(t.igst), nonTaxable: f(t.nonTaxable), roundOff: f(t.roundOff), total: f(t.total), amountPaid: "0.00", balance: f(t.total) },
    gstSummary: t.gstSummary.map((g) => ({ hsn: g.hsn, rate: D(g.rate).toFixed(2), taxable: f(g.taxable), cgst: f(g.cgst), sgst: f(g.sgst), igst: f(g.igst) })),
    amountInWords: amountInWords(t.total), paymentMode: "—",
    notes: [`Valid until ${formatDateIN(q.validUntil)}. Prices and offers are subject to change after this date; vehicle subject to availability.`, q.notes].filter(Boolean).join("\n"),
  };
  const template = parseTemplate(tpl?.config);
  return { doc, template: { ...template, title: "QUOTATION", show: { ...template.show, signature: true, bankDetails: false, upi: false } }, quotation: q };
}
