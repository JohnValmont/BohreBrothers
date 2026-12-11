import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/server/db";
import { createDraft, issueInvoice } from "@/lib/server/services/billing";
import { closeDay, payBill, recordMovement, recordSupplierPayment, reopenDay, saveBill } from "@/lib/server/services/money";
import { balances, book, payables, receivables } from "@/lib/server/queries/money";
import { dateOnly, todayIST, toISODate, addDays } from "@/lib/core/dates";
import { fixtures, resetDb } from "./setup";

let f: Awaited<ReturnType<typeof fixtures>>;
beforeEach(async () => {
  await resetDb();
  f = await fixtures();
});

const today = todayIST();
const iso = (n = 0) => toISODate(addDays(today, n));

async function expenseCat(name = "Rent") {
  return db.category.upsert({ where: { name_type: { name, type: "EXPENSE" } }, update: {}, create: { name, type: "EXPENSE" } });
}

describe("owner money", () => {
  it("derives cash and bank from receipts, expenses, supplier payments and owner movements", async () => {
    await recordMovement({ kind: "OPENING", account: "CASH", amount: "10000", date: iso(-10), notes: null }, f.actor);
    await recordMovement({ kind: "OPENING", account: "BANK", amount: "-5000", date: iso(-10), notes: null }, f.actor);
    // A bill paid partly in cash: the receipt counts once, the auto-posted sales income does not double it.
    const draft = await createDraft({
      customerId: f.customer.id, invoiceDate: iso(-5), placeOfSupply: "23", pricesIncludeGst: true, paymentMode: "CASH",
      items: [{ kind: "VEHICLE", description: "Volt X", hsn: "87116010", qty: "1", rate: "105000", discount: "0", gstRate: "5", unitId: f.unit.id }],
      sale: {}, initialPayment: { amount: "30000", mode: "CASH" },
    }, f.actor);
    await issueInvoice(draft.id, f.actor);
    const rent = await expenseCat();
    await db.transaction.create({ data: { type: "EXPENSE", categoryId: rent.id, amount: "2500.50", date: dateOnly(iso(-4)), mode: "UPI" } });
    await recordMovement({ kind: "TRANSFER", account: "CASH", amount: "20000", date: iso(-3), notes: null }, f.actor);
    await recordMovement({ kind: "DRAWING", account: "CASH", amount: "1000", date: iso(-2), notes: null }, f.actor);
    const sup = await db.supplier.create({ data: { name: "OEM" } });
    const pu = await db.purchase.create({ data: { supplierId: sup.id, billNo: "B1", billDate: dateOnly(iso(-8)), taxable: "100000", gstAmount: "5000", total: "105000" } });
    await recordSupplierPayment({ id: pu.id, amount: "40000", paidOn: iso(-1), mode: "CHEQUE", reference: "000123" }, f.actor);

    const b = await balances(today);
    expect(b.CASH.toFixed(2)).toBe("19000.00"); // 10000 + 30000 − 20000 − 1000
    expect(b.BANK.toFixed(2)).toBe("-27500.50"); // −5000 − 2500.50 + 20000 − 40000
    // Balance before the receipt
    expect((await balances(dateOnly(iso(-6)))).CASH.toFixed(2)).toBe("10000.00");

    const cb = await book("CASH", dateOnly(iso(-5)), today);
    expect(cb.opening.toFixed(2)).toBe("10000.00");
    expect(cb.closing.toFixed(2)).toBe("19000.00");
    expect(cb.lines.map((l) => l.kind)).toEqual(["receipt", "transfer", "drawing"]);

    const pay = await payables(today);
    expect(pay.total.toFixed(2)).toBe("65000.00");
    expect((await db.purchase.findUniqueOrThrow({ where: { id: pu.id } })).amountPaid.toFixed(2)).toBe("40000.00");
    await expect(recordSupplierPayment({ id: pu.id, amount: "65000.01", paidOn: iso(0), mode: "UPI", reference: null }, f.actor)).rejects.toThrow(/Only ₹65000.00 is due/);

    const recv = await receivables(today);
    expect(recv.billTotal.toFixed(2)).toBe("75000.00");
  });

  it("day close posts the variance so the book matches the drawer, and reopening removes it", async () => {
    await recordMovement({ kind: "OPENING", account: "CASH", amount: "5000", date: iso(-3), notes: null }, f.actor);
    const c = await closeDay({ date: iso(-1), counted: "4800", notes: "short" }, f.actor);
    expect(c.expected.toFixed(2)).toBe("5000.00");
    expect(c.variance.toFixed(2)).toBe("-200.00");
    expect((await balances(today)).CASH.toFixed(2)).toBe("4800.00");
    await expect(closeDay({ date: iso(-1), counted: "4800", notes: null }, f.actor)).rejects.toThrow(/already closed/);
    await expect(closeDay({ date: iso(1), counted: "1", notes: null }, f.actor)).rejects.toThrow(/future/);
    await reopenDay(c.id, f.actor);
    expect((await balances(today)).CASH.toFixed(2)).toBe("5000.00");
    const m = await closeDay({ date: iso(-1), counted: "5000", notes: null }, f.actor);
    expect(m.variance.toFixed(2)).toBe("0.00");
    expect(await db.moneyMovement.count({ where: { kind: "ADJUSTMENT", deletedAt: null } })).toBe(0);
  });

  it("pays a monthly bill once per month as an ordinary expense", async () => {
    const cat = await expenseCat("Electricity");
    const bill = await saveBill({ id: undefined, name: "Electricity", categoryId: cat.id, amount: "9000", dueDay: 12, mode: "UPI", party: "MPMKVVCL", active: true }, f.actor);
    const t = await payBill({ id: bill.id, amount: "8750.40", date: iso(0), reference: null }, f.actor);
    expect(t.sourceType).toBeNull(); // editable in Income & expenses
    expect(t.amount.toFixed(2)).toBe("8750.40");
    await expect(payBill({ id: bill.id, amount: "9000", date: iso(0), reference: null }, f.actor)).rejects.toThrow(/already marked paid/);
    expect((await db.recurringBill.findUniqueOrThrow({ where: { id: bill.id } })).lastTxnId).toBe(t.id);
  });

  it("allows one opening balance per account", async () => {
    await recordMovement({ kind: "OPENING", account: "BANK", amount: "1", date: iso(-1), notes: null }, f.actor);
    await expect(recordMovement({ kind: "OPENING", account: "BANK", amount: "2", date: iso(-1), notes: null }, f.actor)).rejects.toThrow(/already exists/);
  });
});
