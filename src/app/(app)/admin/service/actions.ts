"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { postIncome, unpost } from "@/lib/server/services/ledger";
import { dateOnly } from "@/lib/core/dates";
import { D } from "@/lib/core/money";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optDate = z.union([date, z.literal("")]).optional().transform((v) => (v ? dateOnly(v) : null));
const optInt = (max: number) => z.union([z.coerce.number().int().min(0).max(max), z.literal("")]).optional().transform((v) => (v === "" || v === undefined ? null : v));
const schema = z.object({
  id: z.string().optional(),
  chassis: z.string().trim().toUpperCase().min(4, "Enter the chassis number"),
  type: z.enum(["FREE", "PAID", "WARRANTY", "BATTERY_CHECK"]),
  status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  serviceDate: date, odometerKm: optInt(500000), batteryHealthPct: optInt(100),
  complaint: z.string().trim().max(500).optional(), workDone: z.string().trim().max(1000).optional(),
  charge: z.union([z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Amount like 450"), z.literal("")]).optional().transform((v) => v || "0"),
  nextServiceDate: optDate,
});

/** Saves a service job. A completed paid job posts its charge to Service income (and re-posts on edit). */
export async function saveService(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("service.manage");
    const d = schema.parse(Object.fromEntries(form.entries()));
    const unit = await db.vehicleUnit.findFirst({ where: { chassisNo: d.chassis }, include: { sale: true } });
    if (!unit) throw new BusinessError(`No vehicle with chassis ${d.chassis}.`);
    if (!unit.sale) throw new BusinessError("This vehicle has not been sold yet; service records are for customer vehicles.");
    const data = {
      unitId: unit.id, customerId: unit.sale.customerId, type: d.type, status: d.status, serviceDate: dateOnly(d.serviceDate), odometerKm: d.odometerKm,
      batteryHealthPct: d.batteryHealthPct, complaint: d.complaint || null, workDone: d.workDone || null, charge: d.charge, nextServiceDate: d.nextServiceDate,
    };
    await db.$transaction(async (tx) => {
      const rec = d.id ? await tx.serviceRecord.update({ where: { id: d.id }, data }) : await tx.serviceRecord.create({ data });
      await unpost(tx, "SERVICE", rec.id);
      if (rec.status === "COMPLETED" && D(rec.charge).gt(0)) {
        const c = await tx.customer.findUniqueOrThrow({ where: { id: rec.customerId } });
        await postIncome(tx, { category: "Service", amount: rec.charge.toFixed(2), date: rec.serviceDate, mode: "CASH", sourceType: "SERVICE", sourceId: rec.id, party: c.name, notes: `${rec.type.toLowerCase()} service ${d.chassis}`, createdById: user.id });
      }
      await audit({ actorId: user.id, action: d.id ? "update" : "create", entity: "ServiceRecord", entityId: rec.id, summary: `${rec.type} service for ${d.chassis} (${rec.status})` }, tx);
    });
    revalidatePath("/admin/service");
  }, "Service record saved");
}
