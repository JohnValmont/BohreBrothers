// Identity-number validation used by KYC forms and the OCR field extractor.

// Verhoeff tables — Aadhaar's last digit is a Verhoeff checksum.
const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function verhoeffValid(num: string): boolean {
  let c = 0;
  const digits = num.split("").reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = d[c][p[i % 8][digits[i]]];
  return c === 0;
}
export function verhoeffDigit(num: string): number {
  let c = 0;
  const digits = num.split("").reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = d[c][p[(i + 1) % 8][digits[i]]];
  return inv[c];
}

export const normalizeAadhaar = (s: string) => s.replace(/\D/g, "");
/** 12 digits, does not start with 0 or 1, valid Verhoeff checksum. */
export function isValidAadhaar(s: string): boolean {
  const n = normalizeAadhaar(s);
  return /^[2-9]\d{11}$/.test(n) && verhoeffValid(n);
}

export const normalizePAN = (s: string) => s.replace(/\s/g, "").toUpperCase();
export const isValidPAN = (s: string) => /^[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]$/.test(normalizePAN(s));

export const normalizePhone = (s: string) => {
  const digits = s.replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
};
export const isValidIndianMobile = (s: string) => /^[6-9]\d{9}$/.test(normalizePhone(s));

/** Indian vehicle registration: MP07AB1234, DL3CAF1234, 22BH1234AA (BH series). */
export const isValidRegistrationNo = (s: string) =>
  /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(s.replace(/[\s-]/g, "").toUpperCase()) ||
  /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s.replace(/[\s-]/g, "").toUpperCase());

export const maskAadhaar = (last4?: string | null) => (last4 ? `XXXX XXXX ${last4}` : "—");
export const maskPAN = (last4?: string | null) => (last4 ? `XXXXXX${last4}` : "—");
