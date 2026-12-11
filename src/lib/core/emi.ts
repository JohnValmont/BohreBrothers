import { addMonthsClamped, daysBetween, dateOnly } from "./dates";
import { D, Decimal, paise, rupee, sum, type MoneyInput } from "./money";

export type InterestMethod = "FLAT" | "REDUCING";

export interface EmiInput {
  principal: MoneyInput; // amount financed (price − down payment)
  annualRate: MoneyInput; // % per annum
  tenureMonths: number;
  method: InterestMethod;
  firstDueDate: Date;
  dueDay?: number; // defaults to the first due date's day
  /** Round the EMI to whole rupees (dealer practice). The final instalment absorbs the difference. */
  roundEmiTo?: "rupee" | "paise";
}

export interface ScheduleRow {
  number: number;
  dueDate: Date;
  openingBalance: Decimal;
  principal: Decimal;
  interest: Decimal;
  amount: Decimal;
  closingBalance: Decimal;
}

export interface Schedule {
  emi: Decimal;
  totalInterest: Decimal;
  totalPayable: Decimal;
  rows: ScheduleRow[];
}

/** Standard reducing-balance EMI: P·i·(1+i)^n / ((1+i)^n − 1), i = monthly rate. */
export function reducingEmi(principal: MoneyInput, annualRate: MoneyInput, n: number): Decimal {
  const P = D(principal);
  const i = D(annualRate).div(1200);
  if (i.isZero()) return P.div(n);
  const f = i.plus(1).pow(n);
  return P.times(i).times(f).div(f.minus(1));
}

export function buildSchedule(input: EmiInput): Schedule {
  const P = D(input.principal);
  const n = input.tenureMonths;
  const rate = D(input.annualRate);
  if (!Number.isInteger(n) || n < 1 || n > 120) throw new Error("Tenure must be 1–120 months");
  if (P.lte(0)) throw new Error("Financed amount must be positive");
  if (rate.isNegative() || rate.gt(60)) throw new Error("Interest rate must be between 0 and 60% p.a.");
  const round = input.roundEmiTo === "paise" ? paise : rupee;
  const first = dateOnly(input.firstDueDate);
  const dueDay = input.dueDay ?? first.getUTCDate();
  const rows: ScheduleRow[] = [];

  if (input.method === "FLAT") {
    // Interest on the original principal for the whole tenure, spread evenly.
    const totalInterest = paise(P.times(rate).times(n).div(1200));
    const emi = round(P.plus(totalInterest).div(n));
    const monthlyInterest = paise(totalInterest.div(n));
    let balance = P;
    let interestLeft = totalInterest;
    for (let k = 1; k <= n; k++) {
      const last = k === n;
      const interest = last ? interestLeft : monthlyInterest;
      const principal = last ? balance : emi.minus(interest);
      const row: ScheduleRow = {
        number: k,
        dueDate: addMonthsClamped(first, k - 1, dueDay),
        openingBalance: balance,
        principal,
        interest,
        amount: principal.plus(interest),
        closingBalance: balance.minus(principal),
      };
      balance = row.closingBalance;
      interestLeft = interestLeft.minus(interest);
      rows.push(row);
    }
  } else {
    const i = rate.div(1200);
    const emi = round(reducingEmi(P, rate, n));
    let balance = P;
    for (let k = 1; k <= n; k++) {
      const last = k === n;
      const interest = paise(balance.times(i));
      let principal = last ? balance : emi.minus(interest);
      if (principal.gt(balance)) principal = balance; // guard against rounding overshoot on short tenures
      const row: ScheduleRow = {
        number: k,
        dueDate: addMonthsClamped(first, k - 1, dueDay),
        openingBalance: balance,
        principal,
        interest,
        amount: principal.plus(interest),
        closingBalance: balance.minus(principal),
      };
      balance = row.closingBalance;
      rows.push(row);
      if (balance.isZero()) break;
    }
  }
  const totalInterest = sum(rows.map((r) => r.interest));
  return { emi: rows[0].amount, totalInterest, totalPayable: P.plus(totalInterest), rows };
}

/** Equivalent annual reducing rate for a flat rate (helps the owner compare with bank offers). */
export function flatToEffectiveRate(flatRate: MoneyInput, n: number): Decimal {
  const P = new Decimal(100000);
  const emi = P.plus(P.times(D(flatRate)).times(n).div(1200)).div(n);
  // bisection on the reducing-EMI formula
  let lo = new Decimal(0), hi = new Decimal(100);
  for (let it = 0; it < 80; it++) {
    const mid = lo.plus(hi).div(2);
    if (reducingEmi(P, mid, n).gt(emi)) hi = mid; else lo = mid;
  }
  return lo.toDecimalPlaces(2);
}

// ───────────────────────────── late fees ─────────────────────────────

export type LateFeeType = "NONE" | "FIXED" | "PERCENT_OF_DUE" | "PER_DAY";

export function lateFee(opts: {
  outstanding: MoneyInput; // unpaid EMI amount for the instalment
  dueDate: Date;
  asOf: Date;
  type: LateFeeType;
  value: MoneyInput;
  graceDays: number;
  cap?: MoneyInput; // optional ceiling
}): Decimal {
  const due = D(opts.outstanding);
  if (due.lte(0) || opts.type === "NONE") return new Decimal(0);
  const late = daysBetween(opts.dueDate, opts.asOf);
  if (late <= opts.graceDays) return new Decimal(0);
  let fee: Decimal;
  switch (opts.type) {
    case "FIXED": fee = D(opts.value); break;
    case "PERCENT_OF_DUE": fee = paise(due.times(D(opts.value)).div(100)); break;
    case "PER_DAY": fee = paise(D(opts.value).times(late)); break;
  }
  if (opts.cap !== undefined && opts.cap !== null && fee.gt(D(opts.cap))) fee = D(opts.cap);
  return fee;
}

// ───────────────────────────── payment allocation ─────────────────────────────

export interface InstallmentState {
  id: string;
  number: number;
  dueDate: Date;
  principal: MoneyInput;
  interest: MoneyInput;
  paidPrincipal: MoneyInput;
  paidInterest: MoneyInput;
  lateFeeCharged: MoneyInput;
  lateFeePaid: MoneyInput;
  status: "PENDING" | "PARTIAL" | "PAID" | "WAIVED";
}

export interface Allocation {
  installmentId: string;
  number: number;
  lateFee: Decimal;
  interest: Decimal;
  principal: Decimal;
  settles: boolean;
}

export function installmentOutstanding(i: InstallmentState) {
  const lateFee = D(i.lateFeeCharged).minus(D(i.lateFeePaid));
  const interest = D(i.interest).minus(D(i.paidInterest));
  const principal = D(i.principal).minus(D(i.paidPrincipal));
  return { lateFee, interest, principal, total: lateFee.plus(interest).plus(principal) };
}

/**
 * Applies a payment to instalments oldest-first, each in the order late fee → interest → principal
 * (the usual RBI-accepted appropriation order). Money left over after the current instalment flows
 * into future instalments, which is how advance payments are handled. Overpaying the whole plan is rejected.
 */
export function allocatePayment(amount: MoneyInput, installments: InstallmentState[]): { allocations: Allocation[]; unapplied: Decimal } {
  let left = paise(amount);
  if (left.lte(0)) throw new Error("Payment amount must be positive");
  const open = installments
    .filter((i) => i.status !== "PAID" && i.status !== "WAIVED")
    .sort((a, b) => a.number - b.number);
  const allocations: Allocation[] = [];
  for (const inst of open) {
    if (left.lte(0)) break;
    const o = installmentOutstanding(inst);
    const fee = Decimal.min(left, Decimal.max(o.lateFee, 0)); left = left.minus(fee);
    const int = Decimal.min(left, Decimal.max(o.interest, 0)); left = left.minus(int);
    const pri = Decimal.min(left, Decimal.max(o.principal, 0)); left = left.minus(pri);
    if (fee.plus(int).plus(pri).gt(0)) {
      allocations.push({
        installmentId: inst.id, number: inst.number, lateFee: fee, interest: int, principal: pri,
        settles: fee.plus(int).plus(pri).eq(o.total),
      });
    }
  }
  return { allocations, unapplied: left };
}

/**
 * Foreclosure (pre-closure) quote: all unpaid principal, interest and late fees on instalments already due,
 * principal (only) on future instalments — future interest is waived — plus a foreclosure charge on that future principal.
 */
export function foreclosureQuote(installments: InstallmentState[], asOf: Date, chargePct: MoneyInput = 0) {
  let dueNow = new Decimal(0);
  let futurePrincipal = new Decimal(0);
  let interestWaived = new Decimal(0);
  for (const i of installments) {
    if (i.status === "PAID" || i.status === "WAIVED") continue;
    const o = installmentOutstanding(i);
    if (dateOnly(i.dueDate) <= dateOnly(asOf)) dueNow = dueNow.plus(o.total);
    else {
      futurePrincipal = futurePrincipal.plus(o.principal).plus(o.lateFee);
      interestWaived = interestWaived.plus(o.interest);
    }
  }
  const charge = paise(futurePrincipal.times(D(chargePct)).div(100));
  return { dueNow, futurePrincipal, interestWaived, charge, total: dueNow.plus(futurePrincipal).plus(charge) };
}
