import { describe, expect, it } from "vitest";
import { computeInvoice, computeLine, gstinCheckDigit, isInterState, isValidGSTIN } from "@/lib/core/gst";

const intra = { inclusive: true, interState: false };

describe("GST line maths", () => {
  it("backs taxable value out of a GST-inclusive price without drifting", () => {
    const l = computeLine({ kind: "VEHICLE", description: "Scooter", qty: 1, rate: "105000", gstRate: 5 }, intra);
    expect(l.taxable.toFixed(2)).toBe("100000.00");
    expect(l.cgst.toFixed(2)).toBe("2500.00");
    expect(l.sgst.toFixed(2)).toBe("2500.00");
    expect(l.total.toFixed(2)).toBe("105000.00");
  });
  it("keeps the quoted total exact when the back-calculation has an odd paisa", () => {
    const l = computeLine({ kind: "VEHICLE", description: "x", qty: 1, rate: "89999", gstRate: 5 }, intra);
    expect(l.taxable.toFixed(2)).toBe("85713.33");
    expect(l.cgst.plus(l.sgst).toFixed(2)).toBe("4285.67");
    expect(l.total.toFixed(2)).toBe("89999.00");
    expect(l.cgst.toFixed(2)).toBe("2142.84"); // half of 4285.67 rounded half-up
    expect(l.sgst.toFixed(2)).toBe("2142.83"); // SGST takes the remainder
  });
  it("adds tax on exclusive prices and applies discounts before tax", () => {
    const l = computeLine({ kind: "ACCESSORY", description: "Helmet", qty: 2, rate: "1000", discount: "100", gstRate: 18 }, { inclusive: false, interState: false });
    expect(l.taxable.toFixed(2)).toBe("1900.00");
    expect(l.cgst.toFixed(2)).toBe("171.00");
    expect(l.total.toFixed(2)).toBe("2242.00");
  });
  it("uses IGST for inter-state supply", () => {
    const l = computeLine({ kind: "VEHICLE", description: "x", qty: 1, rate: "105000", gstRate: 5 }, { inclusive: true, interState: true });
    expect(l.igst.toFixed(2)).toBe("5000.00");
    expect(l.cgst.isZero() && l.sgst.isZero()).toBe(true);
  });
  it("charges no GST on insurance and registration pass-through lines", () => {
    const l = computeLine({ kind: "INSURANCE", description: "Insurance", qty: 1, rate: "4500", gstRate: 18 }, intra);
    expect(l.gstRate.toString()).toBe("0");
    expect(l.total.toFixed(2)).toBe("4500.00");
  });
  it("rejects bad input", () => {
    expect(() => computeLine({ kind: "VEHICLE", description: "x", qty: 0, rate: 1, gstRate: 5 }, intra)).toThrow();
    expect(() => computeLine({ kind: "VEHICLE", description: "x", qty: 1, rate: 100, discount: 200, gstRate: 5 }, intra)).toThrow();
    expect(() => computeLine({ kind: "VEHICLE", description: "x", qty: 1, rate: 100, gstRate: 40 }, intra)).toThrow();
  });
});

describe("invoice totals", () => {
  const lines = [
    { kind: "VEHICLE" as const, description: "Scooter", hsn: "87116010", qty: 1, rate: "89999", discount: "2000", gstRate: 5 },
    { kind: "CHARGER" as const, description: "Charger", hsn: "85044090", qty: 1, rate: "0", gstRate: 5 },
    { kind: "ACCESSORY" as const, description: "Helmet", hsn: "65061010", qty: 1, rate: "1299", gstRate: 18 },
    { kind: "INSURANCE" as const, description: "Insurance", qty: 1, rate: "4321.50", gstRate: 0 },
    { kind: "REGISTRATION" as const, description: "RTO", qty: 1, rate: "1250", gstRate: 0 },
  ];
  it("sums lines, separates pass-through charges and rounds to the rupee", () => {
    const t = computeInvoice(lines, intra);
    expect(t.nonTaxable.toFixed(2)).toBe("5571.50");
    // grand total = 87999 + 0 + 1299 + 5571.50
    expect(t.grossTotal.toFixed(2)).toBe("94869.50");
    expect(t.total.toFixed(2)).toBe("94870.00");
    expect(t.roundOff.toFixed(2)).toBe("0.50");
    // identity: taxable + all taxes + non-taxable = gross
    expect(t.subtotal.plus(t.cgst).plus(t.sgst).plus(t.igst).plus(t.nonTaxable).eq(t.grossTotal)).toBe(true);
    expect(t.gstSummary).toHaveLength(3);
    expect(t.discountTotal.toFixed(2)).toBe("2000.00");
  });
  it("detects inter-state supply from state codes", () => {
    expect(isInterState("23", "23")).toBe(false);
    expect(isInterState("23", "09")).toBe(true);
    expect(isInterState("23", null)).toBe(false);
  });
});

describe("GSTIN", () => {
  it("validates the check digit", () => {
    expect(isValidGSTIN("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGSTIN("27AAPFU0939F1ZX")).toBe(false);
    expect(isValidGSTIN("garbage")).toBe(false);
    const base = "23ABCDE1234F1Z";
    expect(isValidGSTIN(base + gstinCheckDigit(base))).toBe(true);
  });
});
