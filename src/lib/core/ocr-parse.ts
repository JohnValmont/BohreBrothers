import { isValidAadhaar, isValidPAN, isValidRegistrationNo, normalizeAadhaar } from "./ids";
import { isValidGSTIN } from "./gst";

export type DocKind = "auto" | "aadhaar" | "pan" | "chassis_plate" | "invoice" | "rc" | "insurance";

export interface ExtractedField {
  key: string;
  label: string;
  value: string;
  confidence: "high" | "medium" | "low"; // high = passed a checksum/format check
}

const clean = (s: string) => s.replace(/[|]/g, "I").replace(/ /g, " ");

function firstMatch(text: string, re: RegExp): string | null {
  const m = re.exec(text);
  return m ? (m[1] ?? m[0]).trim() : null;
}

function findDate(text: string, label: RegExp): string | null {
  const re = new RegExp(label.source + String.raw`[^\d]{0,25}(\d{1,2})[\/\-. ](\d{1,2}|[A-Za-z]{3})[\/\-. ](\d{2,4})`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const mon = /\d/.test(m[2]) ? Number(m[2]) : months.indexOf(m[2].toLowerCase()) + 1;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (!mon || mon > 12 || Number(m[1]) > 31) return null;
  return `${y}-${String(mon).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
}

/**
 * Turns raw OCR text into candidate form fields. Every value is a suggestion that the user reviews
 * before saving; confidence is "high" only when a checksum or strict format validated it.
 */
export function extractFields(raw: string, kind: DocKind = "auto"): ExtractedField[] {
  const text = clean(raw);
  const upper = text.toUpperCase();
  const out: ExtractedField[] = [];
  const push = (key: string, label: string, value: string | null, confidence: ExtractedField["confidence"]) => {
    if (value && !out.some((f) => f.key === key)) out.push({ key, label, value, confidence });
  };

  // Aadhaar: 12 digits in groups of 4. Only accept if Verhoeff checksum passes, to avoid grabbing phone/account numbers.
  if (kind === "auto" || kind === "aadhaar") {
    const candidates = upper.match(/\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/g) ?? [];
    const valid = candidates.map(normalizeAadhaar).find(isValidAadhaar);
    if (valid) push("aadhaar", "Aadhaar number", valid, "high");
    else if (kind === "aadhaar" && candidates[0]) push("aadhaar", "Aadhaar number (checksum failed — verify)", normalizeAadhaar(candidates[0]), "low");
    push("dob", "Date of birth", findDate(text, /(?:DOB|Date of Birth|जन्म तिथि|Year of Birth)/), "medium");
    const gender = firstMatch(upper, /\b(MALE|FEMALE|TRANSGENDER)\b/);
    if (gender) push("gender", "Gender", gender[0] + gender.slice(1).toLowerCase(), "medium");
  }

  if (kind === "auto" || kind === "pan") {
    const pans = upper.match(/\b[A-Z]{5}\d{4}[A-Z]\b/g) ?? [];
    const pan = pans.find(isValidPAN);
    if (pan) push("pan", "PAN", pan, "high");
  }

  // GSTIN with check digit
  const gstins = upper.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g) ?? [];
  const gst = gstins.find(isValidGSTIN);
  if (gst) push("gstin", "GSTIN", gst, "high");

  // Vehicle identifiers. Labels vary a lot between OEM plates, invoices and RCs.
  const chassis =
    firstMatch(upper, /(?:CHASSIS|CHASIS|FRAME|VIN)\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*([A-Z0-9]{10,17})/) ??
    firstMatch(upper, /\b(M[A-Z0-9]{2}[A-Z0-9]{14})\b/); // Indian WMI codes start with M
  if (chassis) push("chassisNo", "Chassis no.", chassis, chassis.length === 17 ? "high" : "medium");
  push("motorNo", "Motor no.", firstMatch(upper, /(?:MOTOR|ENGINE)\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*([A-Z0-9\-]{6,20})/), "medium");
  push("batteryNo", "Battery no.", firstMatch(upper, /BATTERY\s*(?:SR\.?|SERIAL)?\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*([A-Z0-9\-]{6,24})/), "medium");
  push("chargerNo", "Charger no.", firstMatch(upper, /CHARGER\s*(?:SR\.?|SERIAL)?\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*([A-Z0-9\-]{6,24})/), "medium");

  const reg = (upper.match(/\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{0,3}[\s-]?\d{4}\b/g) ?? [])
    .map((s) => s.replace(/[\s-]/g, ""))
    .find(isValidRegistrationNo);
  if (reg && (kind === "auto" || kind === "rc" || kind === "insurance")) push("registrationNo", "Registration no.", reg, "medium");

  if (kind === "auto" || kind === "insurance") {
    push("policyNo", "Policy no.", firstMatch(upper, /POLICY\s*(?:NO\.?|NUMBER|#)\s*[:\-]?\s*([A-Z0-9\/\-]{6,30})/), "medium");
    push("insurer", "Insurer", firstMatch(text, /\b([A-Z][A-Za-z&. ]{2,40}(?:General )?Insurance(?: Co(?:mpany)?\.?)?(?: Ltd\.?| Limited)?)/), "low");
    push("insuranceExpiry", "Policy expiry", findDate(text, /(?:Expiry|Valid (?:till|upto)|To|Period of Insurance.*?to)/), "low");
  }

  if (kind === "auto" || kind === "invoice") {
    push("invoiceNo", "Invoice no.", firstMatch(upper, /(?:INVOICE|BILL)\s*(?:NO\.?|NUMBER|#)\s*[:\-]?\s*([A-Z0-9\/\-]{3,30})/), "medium");
    push("invoiceDate", "Invoice date", findDate(text, /(?:Invoice Date|Bill Date|Dated|Date)/), "medium");
    const total = firstMatch(upper, /(?:GRAND TOTAL|TOTAL AMOUNT|NET AMOUNT|AMOUNT PAYABLE|TOTAL)\s*[:\-]?\s*(?:RS\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/);
    if (total) push("total", "Total amount", total.replace(/,/g, ""), "medium");
    push("hsn", "HSN code", firstMatch(upper, /HSN(?:\/SAC)?\s*(?:CODE)?\s*[:\-]?\s*(\d{4,8})/), "medium");
  }

  // Phone & pincode
  const phone = firstMatch(text, /(?:\+91[\s-]?)?\b([6-9]\d{9})\b/);
  push("phone", "Mobile", phone, "medium");
  push("pincode", "PIN code", firstMatch(text, /\b([1-9]\d{2}\s?\d{3})\b(?!\d)/)?.replace(/\s/g, "") ?? null, "low");

  // Name: on Aadhaar/PAN the name is usually the line before DOB / after "Name"
  const nameLabelled = firstMatch(text, /(?:^|\n)\s*(?:Name|नाम)\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,40})/i);
  if (nameLabelled) push("name", "Name", titleCase(nameLabelled), "medium");
  else if (kind === "aadhaar") {
    const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const dobIdx = lines.findIndex((l) => /DOB|Date of Birth|Year of Birth/i.test(l));
    const cand = dobIdx > 0 ? lines[dobIdx - 1] : null;
    if (cand && /^[A-Za-z .]{3,40}$/.test(cand)) push("name", "Name", titleCase(cand), "low");
  }
  return out;
}

export const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();
