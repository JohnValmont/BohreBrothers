import { describe, expect, it } from "vitest";
import { accountForMode, ageBucket, ageingTotals, billDueDate, billState, budgetStatus, cashVariance, gstNet, movementEffect } from "@/lib/core/owner-finance";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("owner finance rules", () => {
  it("maps payment modes to cash or bank; in-house EMI is not money", () => {
    expect(accountForMode("CASH")).toBe("CASH");
    for (const m of ["UPI", "CARD", "BANK_TRANSFER", "CHEQUE", "FINANCE"]) expect(accountForMode(m)).toBe("BANK");
    expect(accountForMode("IN_HOUSE_EMI")).toBeNull();
  });

  it("rates budgets: ok below 80 %, warn from 80 %, over above 100 %", () => {
    expect(budgetStatus("7999", "10000").tone).toBe("ok");
    expect(budgetStatus("8000", "10000")).toMatchObject({ tone: "warn", pct: 80 });
    expect(budgetStatus("10000", "10000").tone).toBe("warn");
    const over = budgetStatus("10000.01", "10000");
    expect(over.tone).toBe("over");
    expect(over.left.toFixed(2)).toBe("-0.01");
    expect(budgetStatus("500", "0").tone).toBe("none");
  });

  it("clamps bill due days to the end of short months", () => {
    expect(billDueDate(d("2026-02-10"), 31).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(billDueDate(d("2028-02-10"), 30).toISOString().slice(0, 10)).toBe("2028-02-29");
    expect(billDueDate(d("2026-12-01"), 5).toISOString().slice(0, 10)).toBe("2026-12-05");
  });

  it("works out bill state for the current month", () => {
    const today = d("2026-12-11");
    expect(billState({ dueDay: 10, lastPaidMonth: null }, today).state).toBe("overdue");
    expect(billState({ dueDay: 10, lastPaidMonth: "2026-11" }, today).state).toBe("overdue");
    expect(billState({ dueDay: 10, lastPaidMonth: "2026-12" }, today).state).toBe("paid");
    expect(billState({ dueDay: 14, lastPaidMonth: null }, today).state).toBe("due-soon");
    expect(billState({ dueDay: 11, lastPaidMonth: null }, today).state).toBe("due-soon");
    expect(billState({ dueDay: 20, lastPaidMonth: null }, today).state).toBe("upcoming");
  });

  it("buckets dues by age", () => {
    expect([0, 30, 31, 60, 61, 90, 91].map(ageBucket)).toEqual(["0–30 days", "0–30 days", "31–60 days", "31–60 days", "61–90 days", "61–90 days", "Over 90 days"]);
    const t = ageingTotals([{ days: 5, amount: "100.10" }, { days: 12, amount: "0.20" }, { days: 200, amount: "50" }]);
    expect(t.map((x) => x.amount.toFixed(2))).toEqual(["100.30", "0.00", "0.00", "50.00"]);
  });

  it("applies owner movements to the right account with the right sign", () => {
    const t = { kind: "TRANSFER", account: "CASH" as const, toAccount: "BANK" as const, amount: "5000" };
    expect(movementEffect(t, "CASH").toFixed(2)).toBe("-5000.00");
    expect(movementEffect(t, "BANK").toFixed(2)).toBe("5000.00");
    expect(movementEffect({ kind: "DRAWING", account: "BANK", toAccount: null, amount: "45000" }, "BANK").toFixed(0)).toBe("-45000");
    expect(movementEffect({ kind: "DRAWING", account: "BANK", toAccount: null, amount: "45000" }, "CASH").toFixed(0)).toBe("0");
    expect(movementEffect({ kind: "OPENING", account: "BANK", toAccount: null, amount: "-20000" }, "BANK").toFixed(0)).toBe("-20000");
    expect(movementEffect({ kind: "CAPITAL", account: "CASH", toAccount: null, amount: "1000" }, "CASH").toFixed(0)).toBe("1000");
  });

  it("labels cash variance and GST net exactly", () => {
    expect(cashVariance("12000.50", "12000.50")).toMatchObject({ label: "matched" });
    expect(cashVariance("12000.50", "11500").variance.toFixed(2)).toBe("-500.50");
    expect(cashVariance("12000", "12100").label).toBe("excess");
    expect(gstNet("40334.16", "50375")).toMatchObject({ credit: true });
    expect(gstNet("40334.16", "50375").net.toFixed(2)).toBe("-10040.84");
  });
});
