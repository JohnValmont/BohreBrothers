"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { dateOnly } from "@/lib/core/dates";
import { D, toMoneyString } from "@/lib/core/money";
import { isValidGSTIN } from "@/lib/core/gst";
import { money } from "@/lib/validation";

const opt = (n: number) => z.string().trim().max(n).optional().transform((v) => v || null);
const supplierSchema = z.object({
  id: z.string().optional(), name: z.string().trim().min(2, "Name required").max(120),
  gstin: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || isValidGSTIN(v), "GSTIN is not valid (check digit failed)"),
  phone: opt(15), email: opt(120), address: opt(300), contactPerson: opt(80), notes: opt(500),
});

export async function saveSupplier(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("suppliers.manage");
    const { id, ...d } = supplierSchema.parse(Object.fromEntries(form.entries()));
    const s = id ? await db.supplier.update({ where: { id }, data: d }) : await db.supplier.create({ data: d });
    await audit({ actorId: user.id, action: id ? "update" : "create", entity: "Supplier", entityId: s.id, summary: `${id ? "Updated" : "Added"} supplier ${s.name}` });
    revalidatePath("/admin/suppliers");
  }, "Supplier saved");
}

const purchaseSchema = z.object({
  supplierId: z.string().min(1, "Pick a supplier"), billNo: z.string().trim().min(1, "Bill number required").max(40),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), taxable: money, gstAmount: money, amountPaid: z.union([money, z.literal("")]).optional().transform((v) => v || "0"),
  status: z.enum(["ORDERED", "RECEIVED", "PAID"]), notes: opt(500),
});

export async function savePurchase(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("suppliers.manage");
    const d = purchaseSchema.parse(Object.fromEntries(form.entries()));
    const total = D(d.taxable).plus(d.gstAmount);
    if (D(d.amountPaid).gt(total)) throw new BusinessError("Amount paid is more than the bill total.");
    const p = await db.purchase.create({ data: { ...d, billDate: dateOnly(d.billDate), total: toMoneyString(total), status: D(d.amountPaid).eq(total) ? "PAID" : d.status } });
    await audit({ actorId: user.id, action: "create", entity: "Purchase", entityId: p.id, summary: `Purchase bill ${p.billNo} ₹${p.total}` });
    revalidatePath("/admin/suppliers");
  }, "Purchase bill recorded. Add its vehicles from Inventory.");
}

export async function payPurchase(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("suppliers.manage");
    const id = String(form.get("id"));
    const amount = money.parse(String(form.get("amount") ?? ""));
    const p = await db.purchase.findUniqueOrThrow({ where: { id } });
    const paid = D(p.amountPaid).plus(amount);
    if (paid.gt(p.total)) throw new BusinessError(`Only ₹${D(p.total).minus(p.amountPaid).toFixed(2)} is due on this bill.`);
    await db.purchase.update({ where: { id }, data: { amountPaid: toMoneyString(paid), status: paid.eq(p.total) ? "PAID" : p.status } });
    await audit({ actorId: user.id, action: "update", entity: "Purchase", entityId: id, summary: `Paid ₹${amount} on ${p.billNo}` });
    revalidatePath("/admin/suppliers");
  }, "Payment recorded");
}
