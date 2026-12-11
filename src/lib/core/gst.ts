import { D, Decimal, paise, rupee, sum, type MoneyInput } from "./money";

export type LineKind = "VEHICLE" | "ACCESSORY" | "SERVICE" | "BATTERY" | "CHARGER" | "INSURANCE" | "REGISTRATION" | "OTHER_CHARGE";
/** Pass-through charges collected on behalf of insurer / RTO: no GST is charged by the dealer on these. */
export const NON_TAXABLE_KINDS: LineKind[] = ["INSURANCE", "REGISTRATION"];

export interface LineInput {
  kind: LineKind;
  description: string;
  details?: string | null;
  hsn?: string | null;
  qty: MoneyInput;
  rate: MoneyInput; // per unit; GST-inclusive or exclusive per invoice setting
  discount?: MoneyInput; // absolute amount on the line, same basis as rate
  gstRate: MoneyInput; // percent, e.g. 5 or 18
  unitId?: string | null;
}

export interface LineResult extends Omit<LineInput, "qty" | "rate" | "discount" | "gstRate"> {
  qty: Decimal;
  rate: Decimal;
  discount: Decimal;
  gstRate: Decimal;
  taxable: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  total: Decimal;
}

export interface InvoiceTotals {
  lines: LineResult[];
  subtotal: Decimal; // taxable value of GST lines
  discountTotal: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  nonTaxable: Decimal;
  grossTotal: Decimal; // before rounding
  roundOff: Decimal;
  total: Decimal;
  gstSummary: { rate: string; hsn: string; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal }[];
}

/**
 * GST for one line. When prices include GST the line total is exactly what the customer was quoted,
 * the taxable value is backed out and tax = total − taxable so nothing drifts by a paisa.
 * Intra-state supplies split tax into CGST + SGST (SGST takes the odd paisa); inter-state uses IGST.
 */
export function computeLine(input: LineInput, opts: { inclusive: boolean; interState: boolean }): LineResult {
  const qty = D(input.qty);
  const rate = D(input.rate);
  const discount = D(input.discount);
  if (qty.lte(0)) throw new Error("Quantity must be positive");
  if (rate.isNegative() || discount.isNegative()) throw new Error("Rate and discount cannot be negative");
  const gross = qty.times(rate).minus(discount);
  if (gross.isNegative()) throw new Error("Discount exceeds line value");

  const nonTaxable = NON_TAXABLE_KINDS.includes(input.kind);
  const gstRate = nonTaxable ? new Decimal(0) : D(input.gstRate);
  if (gstRate.isNegative() || gstRate.gt(28)) throw new Error("GST rate must be between 0 and 28");

  let taxable: Decimal;
  let tax: Decimal;
  if (opts.inclusive) {
    const total = paise(gross);
    taxable = paise(total.div(gstRate.div(100).plus(1)));
    tax = total.minus(taxable);
  } else {
    taxable = paise(gross);
    tax = paise(taxable.times(gstRate).div(100));
  }
  let cgst = new Decimal(0), sgst = new Decimal(0), igst = new Decimal(0);
  if (opts.interState) igst = tax;
  else {
    cgst = paise(tax.div(2));
    sgst = tax.minus(cgst);
  }
  return {
    ...input,
    qty, rate, discount, gstRate,
    taxable, cgst, sgst, igst,
    total: taxable.plus(tax),
  };
}

export function computeInvoice(lines: LineInput[], opts: { inclusive: boolean; interState: boolean; roundToRupee?: boolean }): InvoiceTotals {
  if (!lines.length) throw new Error("Invoice needs at least one line");
  const results = lines.map((l) => computeLine(l, opts));
  const taxLines = results.filter((l) => !NON_TAXABLE_KINDS.includes(l.kind));
  const ntLines = results.filter((l) => NON_TAXABLE_KINDS.includes(l.kind));
  const subtotal = sum(taxLines.map((l) => l.taxable));
  const cgst = sum(results.map((l) => l.cgst));
  const sgst = sum(results.map((l) => l.sgst));
  const igst = sum(results.map((l) => l.igst));
  const nonTaxable = sum(ntLines.map((l) => l.total));
  const grossTotal = sum(results.map((l) => l.total));
  const total = opts.roundToRupee === false ? grossTotal : rupee(grossTotal);

  const groups = new Map<string, InvoiceTotals["gstSummary"][number]>();
  for (const l of taxLines) {
    const key = `${l.hsn ?? ""}|${l.gstRate.toFixed(2)}`;
    const g = groups.get(key) ?? { rate: l.gstRate.toString(), hsn: l.hsn ?? "", taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0) };
    g.taxable = g.taxable.plus(l.taxable);
    g.cgst = g.cgst.plus(l.cgst);
    g.sgst = g.sgst.plus(l.sgst);
    g.igst = g.igst.plus(l.igst);
    groups.set(key, g);
  }

  return {
    lines: results,
    subtotal,
    discountTotal: sum(results.map((l) => l.discount)),
    cgst, sgst, igst, nonTaxable, grossTotal,
    roundOff: total.minus(grossTotal),
    total,
    gstSummary: [...groups.values()],
  };
}

/** Inter-state when the place of supply (customer's state) differs from the agency's GST state. */
export const isInterState = (agencyStateCode: string, placeOfSupply: string | null | undefined) =>
  !!placeOfSupply && placeOfSupply !== agencyStateCode;

const GSTIN_RE = /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Validates format and the mod-36 check digit used by GSTN. */
export function isValidGSTIN(gstin: string): boolean {
  const g = gstin.trim().toUpperCase();
  if (!GSTIN_RE.test(g)) return false;
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const v = GSTIN_CHARS.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(v / 36) + (v % 36);
  }
  const check = GSTIN_CHARS[(36 - (total % 36)) % 36];
  return check === g[14];
}

export function gstinCheckDigit(first14: string): string {
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const v = GSTIN_CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(v / 36) + (v % 36);
  }
  return GSTIN_CHARS[(36 - (total % 36)) % 36];
}

export const INDIAN_STATES: { code: string; name: string }[] = [
  ["01", "Jammu and Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"],
  ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"],
  ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"],
  ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"],
  ["24", "Gujarat"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"],
  ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman and Nicobar Islands"],
  ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"],
].map(([code, name]) => ({ code, name }));
