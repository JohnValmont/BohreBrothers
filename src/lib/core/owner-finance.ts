// Pure rules for the owner's money view: which account a payment mode lands in, budget and bill status,
// ageing buckets. No database access here, so every rule is unit-tested in tests/unit/owner-finance.test.ts.
import { D, type Decimal, type MoneyInput } from "./money";

export type Account = "CASH" | "BANK";
export const ACCOUNT_LABEL: Record<Account, string> = { CASH: "Cash in hand", BANK: "Bank (UPI, card, cheque, transfer)" };

/**
 * Where money paid in a given mode ends up. Cash stays in the drawer; UPI, card, cheque, bank transfer and a
 * financer's disbursal reach the bank. In-house EMI is a promise to pay, not money, so it reaches no account.
 */
export function accountForMode(mode: string): Account | null {
  if (mode === "CASH") return "CASH";
  if (mode === "IN_HOUSE_EMI") return null;
  return "BANK";
}

export type BudgetTone = "none" | "ok" | "warn" | "over";

/** Spend against a monthly budget. Warn from 80 %, over above 100 %. */
export function budgetStatus(spent: MoneyInput, budget: MoneyInput): { pct: number; tone: BudgetTone; left: Decimal } {
  const b = D(budget), s = D(spent);
  if (b.lte(0)) return { pct: 0, tone: "none", left: D(0) };
  const exact = s.div(b).times(100); // compare before rounding, so 79.99 % is not shown as a warning
  return { pct: exact.toDecimalPlaces(0).toNumber(), tone: s.gt(b) ? "over" : exact.gte(80) ? "warn" : "ok", left: b.minus(s) };
}

/** Month key "YYYY-MM" for a date-only value (UTC midnight, as the app stores dates). */
export const monthKey = (d: Date) => d.toISOString().slice(0, 7);

/** Due date of a monthly bill in the month of `ref`. Due days above 28 are clamped to the month's last day. */
export function billDueDate(ref: Date, dueDay: number): Date {
  const y = ref.getUTCFullYear(), m = ref.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(Math.max(1, dueDay), last)));
}

export type BillState = "paid" | "overdue" | "due-soon" | "upcoming";

/** State of a monthly bill for the month containing `today`. Due soon = within the next `soonDays` days. */
export function billState(bill: { dueDay: number; lastPaidMonth: string | null }, today: Date, soonDays = 3): { state: BillState; due: Date } {
  const due = billDueDate(today, bill.dueDay);
  if (bill.lastPaidMonth && bill.lastPaidMonth >= monthKey(today)) return { state: "paid", due };
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { state: "overdue", due };
  return { state: days <= soonDays ? "due-soon" : "upcoming", due };
}

export const AGE_BUCKETS = ["0–30 days", "31–60 days", "61–90 days", "Over 90 days"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

export function ageBucket(days: number): AgeBucket {
  if (days <= 30) return AGE_BUCKETS[0];
  if (days <= 60) return AGE_BUCKETS[1];
  if (days <= 90) return AGE_BUCKETS[2];
  return AGE_BUCKETS[3];
}

/** Sums amounts into the four ageing buckets, in bucket order. */
export function ageingTotals(rows: { days: number; amount: MoneyInput }[]): { bucket: AgeBucket; amount: Decimal }[] {
  const out = AGE_BUCKETS.map((bucket) => ({ bucket, amount: D(0) }));
  for (const r of rows) {
    const i = AGE_BUCKETS.indexOf(ageBucket(r.days));
    out[i].amount = out[i].amount.plus(D(r.amount));
  }
  return out;
}

/** Signed effect of an owner movement on one account. */
export function movementEffect(m: { kind: string; account: Account; toAccount: Account | null; amount: MoneyInput }, on: Account): Decimal {
  const a = D(m.amount);
  switch (m.kind) {
    case "OPENING":
    case "ADJUSTMENT":
      return m.account === on ? a : D(0);
    case "CAPITAL":
      return m.account === on ? a : D(0);
    case "DRAWING":
      return m.account === on ? a.negated() : D(0);
    case "TRANSFER":
      if (m.account === on) return a.negated();
      if (m.toAccount === on) return a;
      return D(0);
    default:
      return D(0);
  }
}

/** Day-close variance: positive means more cash in the drawer than the book says (excess), negative is a shortage. */
export function cashVariance(expected: MoneyInput, counted: MoneyInput): { variance: Decimal; label: "matched" | "excess" | "short" } {
  const v = D(counted).minus(D(expected));
  return { variance: v, label: v.isZero() ? "matched" : v.gt(0) ? "excess" : "short" };
}

/** Net GST to pay for a period: output tax on sales minus input tax on purchases. Negative means credit carried forward. */
export function gstNet(output: MoneyInput, input: MoneyInput): { net: Decimal; credit: boolean } {
  const net = D(output).minus(D(input));
  return { net, credit: net.lt(0) };
}
