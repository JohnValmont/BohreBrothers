import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/server/db";
import { importPaperBill } from "@/lib/server/services/paper-bill";
import { normalizePaperBill, type PaperBill } from "@/lib/core/paper-bill";
import { paperBill011Raw } from "../fixtures/paper-bill-011";
import { fixtures, resetDb } from "./setup";

let f: Awaited<ReturnType<typeof fixtures>>;
beforeEach(async () => {
  await resetDb();
  f = await fixtures();
});

// What staff end up with after review: the ₹40,000 "जमा" was ₹30,000 cash at sale plus the ₹10,000 bank transfer.
const reviewed = (): PaperBill => ({
  ...normalizePaperBill(paperBill011Raw),
  payments: [
    { amount: "30000", date: "2026-10-16", mode: "CASH", note: "At sale" },
    { amount: "10000", date: "2026-11-13", mode: "BANK_TRANSFER", note: "office BR" },
  ],
});

describe("paper bill import", () => {
  it("adds the customer and vehicle, issues the bill and records each dated payment", async () => {
    const out = await importPaperBill({ bill: reviewed(), modelId: f.model.id, purchasePrice: "52000", issue: true, canAddStock: true }, f.actor);
    expect(out).toMatchObject({ createdCustomer: true, createdUnit: true, issued: true, paymentsRecorded: 2 });

    const inv = await db.invoice.findUniqueOrThrow({ where: { id: out.invoiceId }, include: { items: true, payments: { orderBy: { paidOn: "asc" } }, customer: true } });
    expect(inv.status).toBe("ISSUED");
    expect(inv.number).toBe("BB/2026-27/00001");
    expect(inv.invoiceDate.toISOString().slice(0, 10)).toBe("2026-10-16");
    expect(inv.total.toFixed(2)).toBe("65000.00");
    expect(inv.cgst.plus(inv.sgst).toFixed(2)).toBe("3095.24"); // correct inclusive GST, not the paper's 3,250
    expect(inv.amountPaid.toFixed(2)).toBe("40000.00");
    expect(inv.payments.map((p) => [p.amount.toFixed(0), p.mode, p.paidOn.toISOString().slice(0, 10)])).toEqual([["30000", "CASH", "2026-10-16"], ["10000", "BANK_TRANSFER", "2026-11-13"]]);
    expect(inv.notes).toContain("paper bill no. 011");
    expect(inv.items[0].details).toContain("Controller: 326009263581");
    expect(inv.customer).toMatchObject({ name: "Narendra Singh Sikarwar", phone: "6261768125", city: "Morena", stateCode: "23" });
    expect((inv.meta as { paperBill: { billNo: string } }).paperBill.billNo).toBe("011");

    const unit = await db.vehicleUnit.findUniqueOrThrow({ where: { chassisNo: "YYK202507053577" } });
    expect(unit).toMatchObject({ status: "SOLD", motorNo: "YYK202507053614", color: "Silver" });
    expect(unit.purchasePrice.toFixed(0)).toBe("52000");
    expect(await db.sale.count({ where: { invoiceId: inv.id } })).toBe(1);
  });

  it("reuses an existing customer (by mobile) and stock unit (by chassis)", async () => {
    const bill = { ...reviewed(), phone: f.customer.phone, chassisNo: f.unit.chassisNo, motorNo: f.unit.motorNo, batteryNo: f.unit.batteryNo };
    const out = await importPaperBill({ bill, issue: false, canAddStock: false }, f.actor);
    expect(out).toMatchObject({ createdCustomer: false, createdUnit: false, customerId: f.customer.id, unitId: f.unit.id, issued: false, paymentsRecorded: 0 });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: out.invoiceId } });
    expect(inv.status).toBe("DRAFT");
    expect(inv.notes).toContain("Payments on paper (record after issuing): ₹30000 cash on 2026-10-16; ₹10000 bank transfer on 2026-11-13.");
    await expect(importPaperBill({ bill, issue: false, canAddStock: false }, f.actor)).rejects.toThrow(/draft bill for chassis .* already exists/);
  });

  it("refuses serial numbers that disagree with stock, sold vehicles and unknown chassis without stock rights", async () => {
    const clash = { ...reviewed(), chassisNo: f.unit.chassisNo, motorNo: "M9", batteryNo: f.unit.batteryNo };
    await expect(importPaperBill({ bill: clash, issue: true, canAddStock: true }, f.actor)).rejects.toThrow(/motor no\. M1, but the bill reads M9/);
    await expect(importPaperBill({ bill: reviewed(), issue: true, canAddStock: false }, f.actor)).rejects.toThrow(/not in stock\. Ask a manager/);
    await expect(importPaperBill({ bill: reviewed(), issue: true, canAddStock: true, modelId: f.model.id }, f.actor)).rejects.toThrow(/purchase cost/);
    await importPaperBill({ bill: reviewed(), modelId: f.model.id, purchasePrice: "52000", issue: true, canAddStock: true }, f.actor);
    await expect(importPaperBill({ bill: reviewed(), issue: true, canAddStock: true }, f.actor)).rejects.toThrow(/already sold/);
    expect(await db.customer.count({ where: { phone: "6261768125" } })).toBe(1); // failed attempts created nothing extra
  });

  it("refuses a bill whose payments exceed its total, before writing anything", async () => {
    const bill = { ...reviewed(), payments: [{ amount: "70000", date: "2026-10-16", mode: "CASH" as const, note: "" }] };
    await expect(importPaperBill({ bill, modelId: f.model.id, purchasePrice: "52000", issue: true, canAddStock: true }, f.actor)).rejects.toThrow(/more than the total/);
    expect(await db.vehicleUnit.count({ where: { chassisNo: "YYK202507053577" } })).toBe(0);
  });
});
