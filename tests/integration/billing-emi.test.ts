import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/server/db";
import { amendIssued, cancelInvoice, createDraft, issueInvoice, recordInvoicePayment } from "@/lib/server/services/billing";
import { forecloseEmi, recordEmiPayment, collectionsSummary } from "@/lib/server/services/emi";
import { dateOnly } from "@/lib/core/dates";
import type { InvoiceInput } from "@/lib/validation";
import { fixtures, resetDb } from "./setup";

let f: Awaited<ReturnType<typeof fixtures>>;
beforeEach(async () => {
  await resetDb();
  f = await fixtures();
});

const baseInput = (unitId: string, customerId: string, extra: Partial<InvoiceInput> = {}): InvoiceInput => ({
  customerId, invoiceDate: "2026-04-05", placeOfSupply: "23", pricesIncludeGst: true, paymentMode: "CASH",
  items: [
    { kind: "VEHICLE", description: "Volt X", hsn: "87116010", qty: "1", rate: "105000", discount: "0", gstRate: "5", unitId },
    { kind: "ACCESSORY", description: "Helmet", hsn: "65061010", qty: "1", rate: "1180", gstRate: "18" },
    { kind: "INSURANCE", description: "Insurance", qty: "1", rate: "4500", gstRate: "0" },
  ],
  sale: {},
  ...extra,
});

describe("billing flow", () => {
  it("issues invoices with gapless numbers, marks stock sold and posts the ledger", async () => {
    const d1 = await createDraft(baseInput(f.unit.id, f.customer.id, { initialPayment: { amount: "50000", mode: "UPI" } }), f.actor);
    expect(d1.number).toBeNull();
    const d2 = await createDraft(baseInput(f.unit2.id, f.customer.id), f.actor);
    const i1 = await issueInvoice(d1.id, f.actor);
    const i2 = await issueInvoice(d2.id, f.actor);
    expect(i1.number).toBe("BB/2026-27/00001");
    expect(i2.number).toBe("BB/2026-27/00002");
    expect(i1.total.toFixed(2)).toBe("110680.00");
    expect(i1.cgst.toFixed(2)).toBe("2590.00"); // 2500 vehicle + 90 helmet
    expect(i1.amountPaid.toFixed(2)).toBe("50000.00");

    const unit = await db.vehicleUnit.findUniqueOrThrow({ where: { id: f.unit.id } });
    expect(unit.status).toBe("SOLD");
    const sale = await db.sale.findUniqueOrThrow({ where: { invoiceId: d1.id } });
    expect(sale.warrantyEnd?.toISOString().slice(0, 10)).toBe("2029-04-05");
    const income = await db.transaction.findMany({ where: { sourceId: d1.id }, include: { category: true } });
    const vs = income.find((t) => t.category.name === "Vehicle Sales")!;
    expect(vs.amount.toFixed(2)).toBe("100000.00");
    expect(vs.costAmount?.toFixed(2)).toBe("85000.00");
    expect(income.find((t) => t.category.name === "Accessories")!.amount.toFixed(2)).toBe("1000.00");
    expect(await db.commission.count()).toBe(2);
  });

  it("refuses to issue twice or sell the same vehicle twice", async () => {
    const d1 = await createDraft(baseInput(f.unit.id, f.customer.id), f.actor);
    const d2 = await createDraft(baseInput(f.unit.id, f.customer.id), f.actor);
    await issueInvoice(d1.id, f.actor);
    await expect(issueInvoice(d1.id, f.actor)).rejects.toThrow(/already been issued/);
    await expect(issueInvoice(d2.id, f.actor)).rejects.toThrow(/already sold/);
    // failed issue must not consume a number
    const d3 = await createDraft(baseInput(f.unit2.id, f.customer.id), f.actor);
    expect((await issueInvoice(d3.id, f.actor)).number).toBe("BB/2026-27/00002");
  });

  it("issues concurrently without duplicate numbers", async () => {
    const extra = await Promise.all([3, 4, 5, 6].map((n) => db.vehicleUnit.create({ data: { modelId: f.model.id, color: "Red", chassisNo: `MD9TEST000000000${n}`, motorNo: `M${n}`, batteryNo: `B${n}`, purchasePrice: "85000", purchaseDate: new Date("2026-01-01") } })));
    const drafts = await Promise.all(extra.map((u) => createDraft(baseInput(u.id, f.customer.id), f.actor)));
    const issued = await Promise.all(drafts.map((d) => issueInvoice(d.id, f.actor)));
    const nums = issued.map((i) => i.number).sort();
    expect(new Set(nums).size).toBe(4);
    expect(nums).toEqual(["BB/2026-27/00001", "BB/2026-27/00002", "BB/2026-27/00003", "BB/2026-27/00004"]);
  });

  it("versions amendments and records balance payments", async () => {
    const d = await createDraft(baseInput(f.unit.id, f.customer.id), f.actor);
    await issueInvoice(d.id, f.actor);
    const input = baseInput(f.unit.id, f.customer.id);
    input.items[0].discount = "2000";
    await expect(amendIssued(d.id, input, "", f.actor)).rejects.toThrow(/reason/);
    const v2 = await amendIssued(d.id, input, "Festival discount approved by owner", f.actor);
    expect(v2.version).toBe(2);
    expect(v2.total.toFixed(2)).toBe("108680.00");
    expect(await db.invoiceVersion.count({ where: { invoiceId: d.id } })).toBe(2);
    const live = await db.transaction.findMany({ where: { sourceId: d.id, deletedAt: null }, include: { category: true } });
    expect(live.find((t) => t.category.name === "Vehicle Sales")!.amount.toFixed(2)).toBe("98095.24");

    await expect(recordInvoicePayment(d.id, { amount: "200000", mode: "CASH", paidOn: "2026-04-06" }, f.actor)).rejects.toThrow(/exceeds/);
    const p = await recordInvoicePayment(d.id, { amount: "108680", mode: "UPI", paidOn: "2026-04-06" }, f.actor);
    expect(p.receiptNo).toBe("RC/2026-27/00001");
  });

  it("cancels: returns the vehicle to stock and reverses income, number never reused", async () => {
    const d = await createDraft(baseInput(f.unit.id, f.customer.id), f.actor);
    const i = await issueInvoice(d.id, f.actor);
    await cancelInvoice(d.id, "Customer changed mind", f.actor);
    expect((await db.vehicleUnit.findUniqueOrThrow({ where: { id: f.unit.id } })).status).toBe("IN_STOCK");
    expect(await db.transaction.count({ where: { sourceId: d.id, deletedAt: null } })).toBe(0);
    const again = await issueInvoice((await createDraft(baseInput(f.unit.id, f.customer.id), f.actor)).id, f.actor);
    expect(i.number).toBe("BB/2026-27/00001");
    expect(again.number).toBe("BB/2026-27/00002");
  });
});

describe("EMI flow", () => {
  async function emiSale() {
    const d = await createDraft(baseInput(f.unit.id, f.customer.id, {
      emi: { downPayment: "30680", annualRate: "12", method: "FLAT", tenureMonths: 10, firstDueDate: "2026-05-05", lateFeeType: "FIXED", lateFeeValue: "200", graceDays: 3, processingFee: "500" },
      initialPayment: { amount: undefined, mode: "CASH" },
    }), f.actor);
    await issueInvoice(d.id, f.actor);
    return db.emiPlan.findFirstOrThrow({ include: { installments: { orderBy: { number: "asc" } } } });
  }

  it("creates the plan and schedule on issue", async () => {
    const plan = await emiSale();
    expect(plan.principal.toFixed(2)).toBe("80000.00");
    expect(plan.totalInterest.toFixed(2)).toBe("8000.00");
    expect(plan.emiAmount.toFixed(2)).toBe("8800.00");
    expect(plan.installments).toHaveLength(10);
    const inv = await db.invoice.findFirstOrThrow();
    expect(inv.amountPaid.toFixed(2)).toBe("30680.00");
    expect(inv.paymentMode).toBe("IN_HOUSE_EMI");
  });

  it("applies partial, late and advance payments in the right order", async () => {
    const plan = await emiSale();
    // On time, partial
    let r = await recordEmiPayment(plan.id, { amount: "5000", mode: "UPI", paidOn: "2026-05-05" }, f.actor);
    expect(r.allocations[0].interest.toFixed(2)).toBe("800.00");
    expect(r.allocations[0].principal.toFixed(2)).toBe("4200.00");
    // Late: rest of #1 incurs ₹200 late fee (paid 2026-05-20 > grace)
    r = await recordEmiPayment(plan.id, { amount: "4000", mode: "CASH", paidOn: "2026-05-20" }, f.actor);
    expect(r.allocations[0].lateFee.toFixed(2)).toBe("200.00");
    expect(r.allocations[0].principal.toFixed(2)).toBe("3800.00");
    const i1 = await db.emiInstallment.findFirstOrThrow({ where: { planId: plan.id, number: 1 } });
    expect(i1.status).toBe("PAID");
    // Advance: pays #2 fully and part of #3
    r = await recordEmiPayment(plan.id, { amount: "10000", mode: "CASH", paidOn: "2026-05-25" }, f.actor);
    expect(r.allocations.map((a) => a.number)).toEqual([2, 3]);
    // Overpayment refused
    await expect(recordEmiPayment(plan.id, { amount: "999999", mode: "CASH", paidOn: "2026-05-25" }, f.actor)).rejects.toThrow(/more than everything outstanding/);
    const interestIncome = await db.transaction.aggregate({ where: { category: { name: "EMI Interest" } }, _sum: { amount: true } });
    expect(interestIncome._sum.amount?.toFixed(2)).toBe("2400.00"); // 800 each on instalments 1, 2 and 3 (interest is settled before principal)
  });

  it("forecloses: collects dues, waives future interest, closes the plan", async () => {
    const plan = await emiSale();
    await recordEmiPayment(plan.id, { amount: "8800", mode: "UPI", paidOn: "2026-05-05" }, f.actor);
    const { quote } = await forecloseEmi(plan.id, { paidOn: "2026-06-01", mode: "BANK_TRANSFER", chargePct: "2" }, f.actor);
    expect(quote.dueNow.toFixed(2)).toBe("0.00");
    expect(quote.futurePrincipal.toFixed(2)).toBe("72000.00");
    expect(quote.interestWaived.toFixed(2)).toBe("7200.00");
    expect(quote.charge.toFixed(2)).toBe("1440.00");
    const after = await db.emiPlan.findUniqueOrThrow({ where: { id: plan.id }, include: { installments: true } });
    expect(after.status).toBe("FORECLOSED");
    expect(after.installments.every((i) => i.status === "PAID")).toBe(true);
  });

  it("reports overdue and defaulters", async () => {
    const plan = await emiSale();
    const s = await collectionsSummary(dateOnly("2026-07-20"));
    expect(s.overdue).toHaveLength(3);
    expect(s.defaulters).toHaveLength(1);
    expect(s.defaulters[0].plan.id).toBe(plan.id);
    expect(s.overdueAmount.toFixed(2)).toBe("27000.00"); // 3 × (8800 + 200 late fee)
    expect(s.collectionRate.toString()).toBe("0");
  });
});
