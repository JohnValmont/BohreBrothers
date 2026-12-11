import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/server/db";
import { runImport } from "@/lib/server/import";
import { fixtures, resetDb } from "./setup";

let f: Awaited<ReturnType<typeof fixtures>>;
beforeEach(async () => {
  await resetDb();
  f = await fixtures();
});
const csv = (s: string) => Buffer.from(s.trim() + "\n");

describe("bulk import", () => {
  it("blocks the whole file when any row is invalid, then imports all rows once fixed", async () => {
    const bad = csv(`name,mobile,aadhaar,pan\nRam Lal,9812345601,,\nBad,12345,,\nKyc Wrong,9812345603,234567890123,`);
    const r1 = await runImport("customers", bad, "c.csv", f.user, true);
    expect(r1.errors.map((e) => e.row)).toEqual([3, 4]);
    expect(r1.imported).toBeUndefined();
    expect(await db.customer.count()).toBe(1); // only the fixture

    const good = csv(`name,mobile,pan\nRam Lal,9812345601,\nSeema,9812345602,ABCPR1234K`);
    const r2 = await runImport("customers", good, "c.csv", f.user, true);
    expect(r2.errors).toEqual([]);
    expect(r2.imported).toBe(2);
    const seema = await db.customer.findFirstOrThrow({ where: { name: "Seema" } });
    expect(seema.panLast4).toBe("234K");
    expect(seema.panEnc).not.toContain("ABCPR1234K");

    const r3 = await runImport("customers", good, "c.csv", f.user, true);
    expect(r3).toMatchObject({ ready: 0, skipped: 2 });
  });

  it("imports vehicles and rejects duplicate chassis numbers", async () => {
    const file = csv(`model,colour,chassis_no,motor_no,battery_no,cost,purchase_date\nVolt X,Red,MD9TEST0000000003,MTR-0003,BAT-0003,"85,000",01/12/2026\nVolt X,Red,MD9TEST0000000001,MTR-0009,BAT-0009,85000,2026-12-01`);
    const r = await runImport("inventory", file, "v.csv", f.user, false);
    expect(r.ready).toBe(1);
    expect(r.errors[0]).toMatchObject({ row: 3 });
    const ok = await runImport("inventory", csv(`model,colour,chassis_no,motor_no,battery_no,cost,purchase_date\nVolt X,Red,MD9TEST0000000003,MTR-0003,BAT-0003,"85,000",01/12/2026`), "v.csv", f.user, true);
    expect(ok.imported).toBe(1);
    const u = await db.vehicleUnit.findUniqueOrThrow({ where: { chassisNo: "MD9TEST0000000003" } });
    expect(u.purchasePrice.toString()).toBe("85000");
    expect(u.purchaseDate.toISOString().slice(0, 10)).toBe("2026-12-01");
  });

  it("imports transactions exactly and is idempotent on re-upload", async () => {
    await db.category.create({ data: { name: "Electricity", type: "EXPENSE" } });
    const file = csv(`date,type,category,amount,mode\n2026-12-01,expense,Electricity,0.10,upi\n2026-12-01,expense,Electricity,0.20,neft`);
    expect((await runImport("transactions", file, "t.csv", f.user, true)).imported).toBe(2);
    expect((await runImport("transactions", file, "t.csv", f.user, true)).skipped).toBe(2);
    const agg = await db.transaction.aggregate({ _sum: { amount: true } });
    expect(agg._sum.amount?.toString()).toBe("0.3");
    expect(await db.transaction.count({ where: { mode: "BANK_TRANSFER" } })).toBe(1);
  });
});
