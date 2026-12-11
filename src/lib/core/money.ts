import Decimal from "decimal.js";

// One configuration for every money computation in the app.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type MoneyInput = Decimal.Value | { toString(): string } | null | undefined;

/** Coerce anything money-like (string, number, Prisma.Decimal, decimal.js) to decimal.js. */
export function D(v: MoneyInput): Decimal {
  if (v === null || v === undefined || v === "") return new Decimal(0);
  if (Decimal.isDecimal(v)) return v as Decimal;
  return new Decimal(typeof v === "number" || typeof v === "string" ? v : v.toString());
}

/** Round to paise (2 dp), half-up — the convention on Indian tax invoices. */
export const paise = (v: MoneyInput) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const rupee = (v: MoneyInput) => D(v).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

export const sum = (values: MoneyInput[]) => values.reduce<Decimal>((a, v) => a.plus(D(v)), new Decimal(0));

/** Fixed 2-dp string, safe for storing in NUMERIC columns and for JSON. */
export const toMoneyString = (v: MoneyInput) => paise(v).toFixed(2);

/** Indian digit grouping: 12,34,567.89 */
export function groupIndian(intPart: string): string {
  const neg = intPart.startsWith("-");
  const s = neg ? intPart.slice(1) : intPart;
  if (s.length <= 3) return (neg ? "-" : "") + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + rest + "," + last3;
}

/** "₹1,23,456.00" — built from the decimal string so no float conversion ever happens. */
export function formatINR(v: MoneyInput, opts: { decimals?: 0 | 2; symbol?: boolean } = {}): string {
  const decimals = opts.decimals ?? 2;
  const d = D(v).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const neg = d.isNegative() && !d.isZero();
  const [i, f] = d.abs().toFixed(decimals).split(".");
  const body = groupIndian(i) + (decimals ? "." + f : "");
  return (neg ? "-" : "") + (opts.symbol === false ? "" : "₹") + body;
}

/** Compact Indian units for KPI cards: ₹4.2 L, ₹1.05 Cr */
export function formatINRCompact(v: MoneyInput): string {
  const d = D(v);
  const a = d.abs();
  const sign = d.isNegative() ? "-" : "";
  if (a.gte(1e7)) return `${sign}₹${a.div(1e7).toDecimalPlaces(2).toString()} Cr`;
  if (a.gte(1e5)) return `${sign}₹${a.div(1e5).toDecimalPlaces(2).toString()} L`;
  if (a.gte(1e3)) return `${sign}₹${a.div(1e3).toDecimalPlaces(1).toString()} K`;
  return formatINR(d, { decimals: 0 });
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
}
function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? ONES[h] + " Hundred" : "", r ? twoDigits(r) : ""].filter(Boolean).join(" ");
}

/** Integer → words in the Indian system (Crore, Lakh, Thousand). Works on strings to stay exact. */
export function integerToIndianWords(intStr: string): string {
  let n = BigInt(intStr);
  if (n === 0n) return "Zero";
  const parts: string[] = [];
  const crore = n / 10000000n;
  n = n % 10000000n;
  if (crore > 0n) parts.push(integerToIndianWords(crore.toString()) + " Crore");
  const lakh = Number(n / 100000n);
  n = n % 100000n;
  if (lakh) parts.push(twoDigits(lakh) + " Lakh");
  const thousand = Number(n / 1000n);
  n = n % 1000n;
  if (thousand) parts.push(twoDigits(thousand) + " Thousand");
  if (n > 0n) parts.push(threeDigits(Number(n)));
  return parts.join(" ");
}

/** "Rupees One Lakh Five Thousand and Fifty Paise Only" */
export function amountInWords(v: MoneyInput): string {
  const d = paise(v).abs();
  const [i, f] = d.toFixed(2).split(".");
  const p = Number(f);
  let out = "Rupees " + integerToIndianWords(i);
  if (p) out += " and " + twoDigits(p) + " Paise";
  return out + " Only";
}
