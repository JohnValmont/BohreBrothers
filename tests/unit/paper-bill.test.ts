import { describe, expect, it } from "vitest";
import { asciiDigits, checkPaperBill, normalizeAmount, normalizeDate, normalizeMobile, normalizePaperBill, paperBillNotes, paperVehicleDetails } from "@/lib/core/paper-bill";
import { paperBill011Raw } from "../fixtures/paper-bill-011";

const TODAY = "2026-12-11";

describe("paper bill normalisers", () => {
  it("reads Hindi digits, rupee marks and the /- suffix", () => {
    expect(asciiDigits("६५०००")).toBe("65000");
    expect(normalizeAmount("61,750")).toBe("61750");
    expect(normalizeAmount("₹ 3,250/-")).toBe("3250");
    expect(normalizeAmount("४०,०००/-")).toBe("40000");
    expect(normalizeAmount("5%")).toBe("5");
    expect(normalizeAmount("")).toBe("");
  });
  it("reads day-first dates and rejects impossible ones", () => {
    expect(normalizeDate("16/10/26")).toBe("2026-10-16");
    expect(normalizeDate("13/11/2026")).toBe("2026-11-13");
    expect(normalizeDate("1.4.26")).toBe("2026-04-01");
    expect(normalizeDate("१६/१०/२६")).toBe("2026-10-16");
    expect(normalizeDate("2026-10-16")).toBe("2026-10-16");
    expect(normalizeDate("31/02/26")).toBe("");
    expect(normalizeDate("16/13/26")).toBe("");
  });
  it("keeps the 10 mobile digits", () => {
    expect(normalizeMobile("62617 68125")).toBe("6261768125");
    expect(normalizeMobile("+91 98260 12345")).toBe("9826012345");
    expect(normalizeMobile("098260 12345")).toBe("9826012345");
  });
});

describe("bill no. 011 (the shop's sample)", () => {
  const bill = normalizePaperBill(paperBill011Raw);

  it("normalises every field", () => {
    expect(bill).toMatchObject({
      billDate: "2026-10-16", phone: "6261768125", chassisNo: "YYK202507053577", motorNo: "YYK202507053614", batteryNo: "L/N-12HS2512010001",
      rate: "61750", gstRate: "5", gstAmount: "3250", total: "65000", amountPaid: "40000", balanceDue: "25000",
      payments: [{ amount: "10000", date: "2026-11-13", mode: "BANK_TRANSFER", note: "बैंक ट्रांसफर (office BR)" }],
    });
    expect(normalizePaperBill(bill)).toEqual(bill); // idempotent
  });

  it("catches the paper's GST arithmetic and the unexplained deposit, without blocking the save", () => {
    const checks = checkPaperBill(bill, TODAY);
    expect(checks.filter((c) => c.level === "error")).toEqual([]);
    const gst = checks.find((c) => c.field === "gstAmount")!;
    expect(gst.message).toContain("5% of the total");
    expect(gst.message).toContain("₹3,095.24"); // GST actually included in ₹65,000 at 5%
    expect(checks.find((c) => c.field === "payments")!.message).toMatch(/add up to ₹10,000.*reads ₹40,000/);
    expect(checks.filter((c) => c.field === "customerName" || c.field === "address" || c.field === "batteryNo")).toHaveLength(3);
    // rate + GST and paid + balance both add up on this bill, so no warning for those
    expect(checks.some((c) => c.field === "total" || c.field === "balanceDue")).toBe(false);
  });

  it("blocks a misread mobile, a future date and payments above the total", () => {
    const bad = normalizePaperBill({ ...paperBill011Raw, phone: "2617 68125", billDate: "16/12/26", payments: [{ amount: "70000", date: "", mode: "CASH", note: "" }] });
    const errs = checkPaperBill(bad, TODAY).filter((c) => c.level === "error").map((c) => c.field);
    expect(errs).toEqual(expect.arrayContaining(["phone", "billDate", "payments"]));
  });

  it("flags a misread digit that breaks rate + GST = total", () => {
    const c = checkPaperBill(normalizePaperBill({ ...paperBill011Raw, rate: "61,450" }), TODAY);
    expect(c.find((x) => x.field === "total")?.message).toContain("₹64,700");
  });

  it("writes notes and line details that keep the paper's numbers", () => {
    expect(paperBillNotes(bill)).toBe("Against paper bill no. 011 dated 2026-10-16. Controller no. 326009263581. The balance is payable in instalments on the 10th of each month.");
    expect(paperVehicleDetails(bill)).toBe("Colour: Silver · Chassis: YYK202507053577 · Motor: YYK202507053614 · Battery: L/N-12HS2512010001 (60V/32Ah) · Charger: LITHIUM · Controller: 326009263581");
  });
});
