// A renderer-neutral view of an invoice, consumed by both the HTML preview and the PDF renderer.
import { INDIAN_STATES } from "./core/gst";
import { amountInWords } from "./core/money";
import type { TemplateConfig } from "./invoice-template";

export type DocLine = { kind: string; description: string; details?: string | null; hsn?: string | null; qty: string; rate: string; discount: string; gstRate: string; taxable: string; cgst: string; sgst: string; igst: string; total: string };
export type InvoiceDoc = {
  agency: { legalName: string; addressLines: string[]; gstin: string; pan?: string | null; phone: string; email?: string | null; stateCode: string; stateName: string; bankName?: string | null; bankAccount?: string | null; bankIfsc?: string | null; upiId?: string | null };
  title: string;
  number: string; // "DRAFT" for drafts
  status: "DRAFT" | "ISSUED" | "CANCELLED";
  date: string; // formatted
  version: number;
  billTo: { name: string; phone: string; email?: string | null; address: string; gstin?: string | null; stateCode?: string | null };
  placeOfSupply: string;
  interState: boolean;
  pricesIncludeGst: boolean;
  lines: DocLine[];
  totals: { subtotal: string; discountTotal: string; cgst: string; sgst: string; igst: string; nonTaxable: string; roundOff: string; total: string; amountPaid: string; balance: string };
  gstSummary: { hsn: string; rate: string; taxable: string; cgst: string; sgst: string; igst: string }[];
  amountInWords: string;
  paymentMode: string;
  emi?: { downPayment: string; emi: string; tenure: number; rate: string; method: string; firstDue: string } | null;
  notes?: string | null;
  cancelReason?: string | null;
};

export const stateLabel = (code?: string | null) => {
  const s = INDIAN_STATES.find((x) => x.code === code);
  return s ? `${s.name} (${s.code})` : code ?? "—";
};

export function sampleDoc(): InvoiceDoc {
  return {
    agency: { legalName: "Bohre Brothers Electric Vehicles", addressLines: ["Shop 4–6, Jhansi Road, Near Gola Ka Mandir Chauraha", "Gwalior – 474005, Madhya Pradesh"], gstin: "23AAKFB4821C1Z5", pan: "AAKFB4821C", phone: "9826012345", email: "sales@bohrebrothers.example", stateCode: "23", stateName: "Madhya Pradesh", bankName: "State Bank of India", bankAccount: "XXXXXXXX4821", bankIfsc: "SBIN0001234", upiId: "bohrebrothers@sbi" },
    title: "TAX INVOICE", number: "BB/2026-27/00042", status: "ISSUED", date: "11 Dec 2026", version: 1,
    billTo: { name: "Asha Verma", phone: "9826012345", address: "21, Alkapuri, Gwalior, Madhya Pradesh, 474011", stateCode: "23" },
    placeOfSupply: stateLabel("23"), interState: false, pricesIncludeGst: true,
    lines: [
      { kind: "VEHICLE", description: "Volta Pro — Electric Scooter", details: "Colour: Bohre Green · Chassis MD9BBVOT110000042 · Motor BLDC3500-000042 · Battery NMC340-000042 · Charger CHG-000042", hsn: "87116010", qty: "1.00", rate: "124999.00", discount: "2000.00", gstRate: "5.00", taxable: "117140.00", cgst: "2928.50", sgst: "2928.50", igst: "0.00", total: "122999.00" },
      { kind: "ACCESSORY", description: "ISI-marked helmet", hsn: "65061010", qty: "1.00", rate: "1299.00", discount: "0.00", gstRate: "18.00", taxable: "1100.85", cgst: "99.08", sgst: "99.07", igst: "0.00", total: "1299.00" },
      { kind: "INSURANCE", description: "Insurance — 1 yr OD + 5 yr TP", hsn: null, qty: "1.00", rate: "5450.00", discount: "0.00", gstRate: "0.00", taxable: "5450.00", cgst: "0.00", sgst: "0.00", igst: "0.00", total: "5450.00" },
      { kind: "REGISTRATION", description: "RTO registration & number plate (HSRP)", hsn: null, qty: "1.00", rate: "1150.00", discount: "0.00", gstRate: "0.00", taxable: "1150.00", cgst: "0.00", sgst: "0.00", igst: "0.00", total: "1150.00" },
    ],
    totals: { subtotal: "118240.85", discountTotal: "2000.00", cgst: "3027.58", sgst: "3027.57", igst: "0.00", nonTaxable: "6600.00", roundOff: "0.00", total: "130898.00", amountPaid: "30898.00", balance: "100000.00" },
    gstSummary: [{ hsn: "87116010", rate: "5.00", taxable: "117140.00", cgst: "2928.50", sgst: "2928.50", igst: "0.00" }, { hsn: "65061010", rate: "18.00", taxable: "1100.85", cgst: "99.08", sgst: "99.07", igst: "0.00" }],
    amountInWords: amountInWords("130898"), paymentMode: "In-house EMI",
    emi: { downPayment: "30898.00", emi: "9584.00", tenure: 12, rate: "12", method: "Flat", firstDue: "11 Jan 2027" },
    notes: null,
  };
}

export type { TemplateConfig };
