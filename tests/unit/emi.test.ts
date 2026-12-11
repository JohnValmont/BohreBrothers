import { describe, expect, it } from "vitest";
import { allocatePayment, buildSchedule, flatToEffectiveRate, foreclosureQuote, lateFee, reducingEmi, type InstallmentState } from "@/lib/core/emi";
import { dateOnly, toISODate } from "@/lib/core/dates";
import { sum } from "@/lib/core/money";

describe("EMI schedule — flat rate", () => {
  const s = buildSchedule({ principal: "60000", annualRate: "12", tenureMonths: 12, method: "FLAT", firstDueDate: dateOnly("2026-01-31") });
  it("charges interest on the original principal", () => {
    expect(s.totalInterest.toFixed(2)).toBe("7200.00");
    expect(s.totalPayable.toFixed(2)).toBe("67200.00");
    expect(s.emi.toFixed(2)).toBe("5600.00");
  });
  it("repays exactly the principal and ends at zero", () => {
    expect(sum(s.rows.map((r) => r.principal)).toFixed(2)).toBe("60000.00");
    expect(s.rows.at(-1)!.closingBalance.isZero()).toBe(true);
  });
  it("clamps due dates to month end", () => {
    expect(toISODate(s.rows[1].dueDate)).toBe("2026-02-28");
    expect(toISODate(s.rows[2].dueDate)).toBe("2026-03-31");
  });
  it("puts rounding differences in the final instalment", () => {
    const odd = buildSchedule({ principal: "55555", annualRate: "11.5", tenureMonths: 7, method: "FLAT", firstDueDate: dateOnly("2026-05-05") });
    expect(odd.rows[0].amount.decimalPlaces()).toBe(0); // rupee-rounded EMI
    expect(sum(odd.rows.map((r) => r.amount)).eq(odd.totalPayable)).toBe(true);
    expect(sum(odd.rows.map((r) => r.principal)).toFixed(2)).toBe("55555.00");
  });
});

describe("EMI schedule — reducing balance", () => {
  it("matches the standard EMI formula", () => {
    // ₹1,00,000 at 12% for 12 months → ₹8,884.88 (textbook value)
    expect(reducingEmi("100000", "12", 12).toFixed(2)).toBe("8884.88");
    const s = buildSchedule({ principal: "100000", annualRate: "12", tenureMonths: 12, method: "REDUCING", firstDueDate: dateOnly("2026-01-10"), roundEmiTo: "paise" });
    expect(s.rows[0].interest.toFixed(2)).toBe("1000.00");
    expect(s.rows[0].principal.toFixed(2)).toBe("7884.88");
    expect(sum(s.rows.map((r) => r.principal)).toFixed(2)).toBe("100000.00");
    expect(s.rows.at(-1)!.closingBalance.isZero()).toBe(true);
    // per-month interest is rounded to paise, so the total sits within a few paise of the textbook 6,618.56
    expect(s.totalInterest.toFixed(2)).toBe("6618.53");
    expect(sum(s.rows.map((r) => r.amount)).eq(s.totalPayable)).toBe(true);
  });
  it("handles 0% interest", () => {
    const s = buildSchedule({ principal: "30000", annualRate: "0", tenureMonths: 7, method: "REDUCING", firstDueDate: dateOnly("2026-01-10") });
    expect(s.totalInterest.isZero()).toBe(true);
    expect(sum(s.rows.map((r) => r.amount)).toFixed(2)).toBe("30000.00");
  });
  it("validates inputs", () => {
    expect(() => buildSchedule({ principal: "0", annualRate: "12", tenureMonths: 12, method: "FLAT", firstDueDate: new Date() })).toThrow();
    expect(() => buildSchedule({ principal: "1000", annualRate: "12", tenureMonths: 0, method: "FLAT", firstDueDate: new Date() })).toThrow();
  });
  it("converts flat to effective reducing rate", () => {
    const eff = flatToEffectiveRate(12, 12);
    expect(eff.gt(21) && eff.lt(22.5)).toBe(true);
  });
});

describe("late fees", () => {
  const base = { outstanding: "5600", dueDate: dateOnly("2026-03-10"), graceDays: 3 };
  it("respects the grace period", () => {
    expect(lateFee({ ...base, asOf: dateOnly("2026-03-13"), type: "FIXED", value: 250 }).toString()).toBe("0");
    expect(lateFee({ ...base, asOf: dateOnly("2026-03-14"), type: "FIXED", value: 250 }).toString()).toBe("250");
  });
  it("supports percent and per-day fees with a cap", () => {
    expect(lateFee({ ...base, asOf: dateOnly("2026-03-20"), type: "PERCENT_OF_DUE", value: 2 }).toFixed(2)).toBe("112.00");
    expect(lateFee({ ...base, asOf: dateOnly("2026-03-20"), type: "PER_DAY", value: 20 }).toFixed(2)).toBe("200.00");
    expect(lateFee({ ...base, asOf: dateOnly("2026-04-30"), type: "PER_DAY", value: 20, cap: 500 }).toFixed(2)).toBe("500.00");
  });
});

describe("payment allocation", () => {
  const mk = (n: number, extra: Partial<InstallmentState> = {}): InstallmentState => ({
    id: `i${n}`, number: n, dueDate: dateOnly(`2026-0${n}-10`), principal: "5000", interest: "600",
    paidPrincipal: 0, paidInterest: 0, lateFeeCharged: 0, lateFeePaid: 0, status: "PENDING", ...extra,
  });
  it("pays late fee, then interest, then principal", () => {
    const { allocations, unapplied } = allocatePayment("1000", [mk(1, { lateFeeCharged: "250" })]);
    expect(allocations[0].lateFee.toString()).toBe("250");
    expect(allocations[0].interest.toString()).toBe("600");
    expect(allocations[0].principal.toString()).toBe("150");
    expect(allocations[0].settles).toBe(false);
    expect(unapplied.isZero()).toBe(true);
  });
  it("spills an advance into future instalments", () => {
    const { allocations } = allocatePayment("8000", [mk(2), mk(1), mk(3)]);
    expect(allocations.map((a) => a.number)).toEqual([1, 2]);
    expect(allocations[0].settles).toBe(true);
    expect(allocations[1].interest.toString()).toBe("600");
    expect(allocations[1].principal.toString()).toBe("1800");
  });
  it("skips paid instalments and reports overpayment", () => {
    const { allocations, unapplied } = allocatePayment("6000", [mk(1, { status: "PAID", paidPrincipal: 5000, paidInterest: 600 }), mk(2)]);
    expect(allocations).toHaveLength(1);
    expect(unapplied.toString()).toBe("400");
  });
  it("rejects non-positive payments", () => {
    expect(() => allocatePayment("0", [mk(1)])).toThrow();
  });
});

describe("foreclosure", () => {
  it("waives future interest and charges a fee on future principal", () => {
    const insts: InstallmentState[] = [1, 2, 3, 4].map((n) => ({
      id: `i${n}`, number: n, dueDate: dateOnly(`2026-0${n}-10`), principal: "5000", interest: "600",
      paidPrincipal: n === 1 ? "5000" : 0, paidInterest: n === 1 ? "600" : 0, lateFeeCharged: n === 2 ? "250" : 0, lateFeePaid: 0,
      status: n === 1 ? "PAID" : "PENDING",
    }));
    const q = foreclosureQuote(insts, dateOnly("2026-02-20"), 2);
    expect(q.dueNow.toFixed(2)).toBe("5850.00"); // instalment 2 incl. late fee
    expect(q.futurePrincipal.toFixed(2)).toBe("10000.00");
    expect(q.interestWaived.toFixed(2)).toBe("1200.00");
    expect(q.charge.toFixed(2)).toBe("200.00");
    expect(q.total.toFixed(2)).toBe("16050.00");
  });
});
