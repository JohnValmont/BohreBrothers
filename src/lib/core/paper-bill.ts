// Handwritten / paper sale bills (the shop's printed "क्र. / नाम / पता / मोटर नं. …" pad, filled in by hand).
// Pure helpers: normalise what the AI read, then cross-check it so staff know exactly which values to compare
// with the paper before anything is saved. No I/O here, so it is unit-tested directly.

import { D } from "./money";
import { isValidIndianMobile } from "./ids";

export const PAPER_PAYMENT_MODES = ["CASH", "BANK_TRANSFER", "UPI", "CHEQUE", "CARD"] as const;
export type PaperPaymentMode = (typeof PAPER_PAYMENT_MODES)[number];

export type PaperPayment = { amount: string; date: string; mode: PaperPaymentMode; note: string };

/** Everything we keep from a paper bill. Amounts are plain decimal strings, dates YYYY-MM-DD, "" when not on the bill. */
export type PaperBill = {
  billNo: string;
  billDate: string;
  customerName: string; // as written (often Devanagari)
  customerNameEnglish: string; // transliteration, for search and the printed bill
  phone: string;
  address: string;
  city: string;
  model: string;
  color: string;
  chassisNo: string;
  motorNo: string;
  batteryNo: string;
  batterySpec: string; // e.g. 60V/32Ah
  controllerNo: string;
  chargerNo: string;
  rate: string; // price before GST, as written
  gstRate: string; // percent
  gstAmount: string; // as written
  total: string; // grand total as written
  payments: PaperPayment[];
  amountPaid: string; // "जमा" total as written
  balanceDue: string; // "बकाया" as written
  remarks: string; // handwritten notes, verbatim
  remarksEnglish: string;
  uncertain: string[]; // field keys the reader was not sure about
};

export const PAPER_BILL_LABELS: Record<Exclude<keyof PaperBill, "payments" | "uncertain">, string> = {
  billNo: "Paper bill no. (क्र.)", billDate: "Bill date (दिनांक)", customerName: "Name as written (नाम)", customerNameEnglish: "Name in English",
  phone: "Mobile (मो.)", address: "Address (पता)", city: "City", model: "Model", color: "Colour", chassisNo: "Chassis no. (चैसिस नं.)",
  motorNo: "Motor no. (मोटर नं.)", batteryNo: "Battery no. (बैटरी नं.)", batterySpec: "Battery spec", controllerNo: "Controller no. (कन्ट्रोलर नं.)",
  chargerNo: "Charger no. (चार्जर नं.)", rate: "Rate before GST (रेट)", gstRate: "GST %", gstAmount: "GST amount on paper", total: "Total (टोटल)",
  amountPaid: "Paid so far (जमा)", balanceDue: "Balance due (बकाया)", remarks: "Handwritten notes", remarksEnglish: "Notes in English",
};

export const emptyPaperBill = (): PaperBill => ({
  billNo: "", billDate: "", customerName: "", customerNameEnglish: "", phone: "", address: "", city: "", model: "", color: "",
  chassisNo: "", motorNo: "", batteryNo: "", batterySpec: "", controllerNo: "", chargerNo: "", rate: "", gstRate: "", gstAmount: "",
  total: "", payments: [], amountPaid: "", balanceDue: "", remarks: "", remarksEnglish: "", uncertain: [],
});

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
/** ०१२… → 012…, so numbers written in Hindi digits parse like any other. */
export const asciiDigits = (s: string) => s.replace(/[०-९]/g, (c) => String(DEVANAGARI_DIGITS.indexOf(c)));

/** "61,750/-", "₹ 3250", "६५०००" → "61750" / "3250" / "65000". Returns "" when no number is present. */
export function normalizeAmount(raw: string): string {
  const s = asciiDigits(raw ?? "").replace(/\/-\s*$/, "").replace(/[₹,\s]|rs\.?|inr/gi, "");
  const m = /\d+(?:\.\d{1,2})?/.exec(s);
  return m ? String(Number(m[0])) : "";
}

/**
 * "16/10/26", "16-10-2026", "16.10.26", "2026-10-16" → "2026-10-16". Indian bills are day-first.
 * Two-digit years are 20xx. Returns "" for anything that is not a real calendar date.
 */
export function normalizeDate(raw: string): string {
  const s = asciiDigits((raw ?? "").trim());
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; } else {
    r = /^(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2}|\d{4})$/.exec(s);
    if (!r) return "";
    d = +r[1]; m = +r[2]; y = r[3].length === 2 ? 2000 + +r[3] : +r[3];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return dt.toISOString().slice(0, 10);
}

/** Keeps the last 10 digits of an Indian mobile ("+91 62617 68125" → "6261768125"). */
export function normalizeMobile(raw: string): string {
  const digits = asciiDigits(raw ?? "").replace(/\D/g, "");
  return digits.length > 10 && /^(91|0)/.test(digits) ? digits.slice(-10) : digits;
}

/** Serial numbers: upper case, no spaces, and the common handwriting slips O→0 only inside digit runs are left to staff. */
export const normalizeSerial = (raw: string) => asciiDigits(raw ?? "").replace(/\s+/g, "").toUpperCase();

const SERIAL_KEYS = ["chassisNo", "motorNo", "batteryNo", "controllerNo", "chargerNo"] as const;
const AMOUNT_KEYS = ["rate", "gstRate", "gstAmount", "total", "amountPaid", "balanceDue"] as const;

/** Applies every normaliser. Safe to run twice. */
export function normalizePaperBill(b: PaperBill): PaperBill {
  const out: PaperBill = { ...b, payments: b.payments.map((p) => ({ ...p })), uncertain: [...new Set(b.uncertain)] };
  for (const k of SERIAL_KEYS) out[k] = normalizeSerial(b[k]);
  for (const k of AMOUNT_KEYS) out[k] = normalizeAmount(b[k]);
  out.billNo = asciiDigits(b.billNo).trim();
  out.billDate = normalizeDate(b.billDate) || b.billDate.trim();
  out.phone = normalizeMobile(b.phone);
  out.payments = b.payments
    .map((p) => ({ amount: normalizeAmount(p.amount), date: normalizeDate(p.date), mode: PAPER_PAYMENT_MODES.includes(p.mode) ? p.mode : "CASH", note: (p.note ?? "").trim() }))
    .filter((p) => p.amount && Number(p.amount) > 0);
  for (const k of ["customerName", "customerNameEnglish", "address", "city", "model", "color", "batterySpec", "remarks", "remarksEnglish"] as const) out[k] = (b[k] ?? "").trim();
  return out;
}

export type BillCheck = { field: string; level: "error" | "warn"; message: string };

const money = (v: string) => (v ? D(v) : null);
const inr = (v: { toFixed(n: number): string }) => `₹${Number(v.toFixed(2)).toLocaleString("en-IN")}`;

/**
 * Cross-checks a paper bill. Handwriting is read by a model, so arithmetic and format checks are what catch a
 * misread digit: if rate + GST ≠ total, or paid + balance ≠ total, one of those numbers is probably wrong.
 * `today` is passed in (YYYY-MM-DD, IST) so the function stays pure.
 */
export function checkPaperBill(b: PaperBill, today: string): BillCheck[] {
  const out: BillCheck[] = [];
  const add = (field: string, level: BillCheck["level"], message: string) => out.push({ field, level, message });

  if (!b.customerName && !b.customerNameEnglish) add("customerNameEnglish", "error", "Customer name is missing.");
  if (!b.phone) add("phone", "error", "Mobile number is missing.");
  else if (!isValidIndianMobile(b.phone)) add("phone", "error", `Mobile "${b.phone}" is not a valid 10-digit Indian number; a digit was probably misread.`);
  if (!b.billDate || !/^\d{4}-\d{2}-\d{2}$/.test(b.billDate)) add("billDate", "error", "Bill date could not be read as a date.");
  else if (b.billDate > today) add("billDate", "error", `Bill date ${b.billDate} is in the future. Check day and month (bills are day/month/year).`);
  if (!b.chassisNo) add("chassisNo", "error", "Chassis number is missing; it is needed to find or add the vehicle.");
  else if (b.chassisNo.length < 8) add("chassisNo", "warn", "Chassis number looks too short.");
  if (!b.motorNo) add("motorNo", "error", "Motor number is missing.");
  if (!b.batteryNo) add("batteryNo", "error", "Battery number is missing.");
  if (b.chassisNo && b.motorNo && b.chassisNo === b.motorNo) add("motorNo", "warn", "Motor number is the same as the chassis number. Many makers do this, but check the paper.");

  const total = money(b.total), rate = money(b.rate), gst = money(b.gstAmount), pct = money(b.gstRate);
  if (!total || total.lte(0)) add("total", "error", "Total amount is missing.");
  if (pct && ![0, 5, 12, 18, 28].includes(pct.toNumber())) add("gstRate", "warn", `GST ${pct.toString()}% is not a standard rate.`);
  if (total && rate && gst && !rate.plus(gst).eq(total)) {
    add("total", "warn", `Rate ${inr(rate)} + GST ${inr(gst)} = ${inr(rate.plus(gst))}, but the total reads ${inr(total)}. One of these digits may be misread.`);
  }
  if (total && pct && gst && pct.gt(0)) {
    const correct = total.times(pct).div(pct.plus(100));
    if (correct.minus(gst).abs().gt(1)) {
      const flat = total.times(pct).div(100);
      add("gstAmount", "warn", flat.minus(gst).abs().lte(1)
        ? `GST on paper (${inr(gst)}) is ${pct.toString()}% of the total. GST included in a ${inr(total)} price is ${inr(correct)}. The saved bill will show the correct figure; the total stays ${inr(total)}.`
        : `GST on paper (${inr(gst)}) does not match ${pct.toString()}% of the total. The saved bill works GST out from the total: ${inr(correct)}.`);
    }
  }

  const paidListed = b.payments.reduce((a, p) => a.plus(p.amount), D(0));
  const paid = money(b.amountPaid), bal = money(b.balanceDue);
  if (total && paid && bal && !paid.plus(bal).eq(total)) add("balanceDue", "warn", `Paid ${inr(paid)} + balance ${inr(bal)} ≠ total ${inr(total)}.`);
  if (paid && b.payments.length && !paidListed.eq(paid)) {
    add("payments", "warn", `The payments listed add up to ${inr(paidListed)}, but "जमा" reads ${inr(paid)}. Check whether an entry is part of another, or missing.`);
  }
  if (total && paidListed.gt(total)) add("payments", "error", `Payments (${inr(paidListed)}) are more than the total (${inr(total)}).`);
  b.payments.forEach((p, i) => {
    if (!p.date) add(`payments.${i}.date`, "warn", `Payment ${i + 1} has no readable date; the bill date will be used.`);
    else if (p.date > today) add(`payments.${i}.date`, "error", `Payment ${i + 1} is dated in the future (${p.date}).`);
    else if (b.billDate && p.date < b.billDate) add(`payments.${i}.date`, "warn", `Payment ${i + 1} (${p.date}) is before the bill date.`);
  });
  for (const k of b.uncertain) {
    if (out.some((c) => c.field === k)) continue;
    const label = (PAPER_BILL_LABELS as Record<string, string>)[k] ?? (k === "payments" ? "Payments" : k);
    add(k, "warn", `${label}: the reader was not sure of this value. Compare it with the paper.`);
  }
  return out;
}

/** The notes printed on the saved bill, so the paper's number and handwritten terms stay with it. */
export function paperBillNotes(b: PaperBill): string {
  const parts = [
    b.billNo && `Against paper bill no. ${b.billNo}${b.billDate ? ` dated ${b.billDate}` : ""}.`,
    b.controllerNo && `Controller no. ${b.controllerNo}.`,
    b.remarksEnglish || b.remarks,
  ].filter(Boolean);
  return parts.join(" ").slice(0, 1000);
}

/** Line details for the vehicle row, matching what the bill editor writes for a stock unit, plus what only the paper has. */
export function paperVehicleDetails(b: PaperBill): string {
  return [
    b.color && `Colour: ${b.color}`, `Chassis: ${b.chassisNo}`, b.motorNo && `Motor: ${b.motorNo}`,
    b.batteryNo && `Battery: ${b.batteryNo}${b.batterySpec ? ` (${b.batterySpec})` : ""}`, b.chargerNo && `Charger: ${b.chargerNo}`, b.controllerNo && `Controller: ${b.controllerNo}`,
  ].filter(Boolean).join(" · ");
}
