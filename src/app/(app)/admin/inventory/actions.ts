"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { unitSchema } from "@/lib/validation";
import { dateOnly } from "@/lib/core/dates";

const strings = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function saveUnit(form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await assertPermission("inventory.edit");
    const raw = strings(form);
    const id = raw.id || null;
    const d = unitSchema.parse(raw);
    const data = {
      modelId: d.modelId, variantId: d.variantId ?? null, color: d.color, chassisNo: d.chassisNo, motorNo: d.motorNo, batteryNo: d.batteryNo,
      chargerNo: d.chargerNo ?? null, purchasePrice: d.purchasePrice, supplierId: d.supplierId ?? null, purchaseId: d.purchaseId ?? null,
      purchaseDate: dateOnly(d.purchaseDate), notes: d.notes ?? null,
    };
    if (data.variantId) {
      const v = await db.modelVariant.findUnique({ where: { id: data.variantId } });
      if (!v || v.modelId !== data.modelId) throw new BusinessError("That variant belongs to a different model.");
    }
    if (id) {
      const before = await db.vehicleUnit.findUniqueOrThrow({ where: { id } });
      if (before.status === "SOLD" && (before.chassisNo !== data.chassisNo || before.modelId !== data.modelId)) throw new BusinessError("A sold vehicle's model and chassis cannot change (they are printed on the invoice).");
      const u = await db.vehicleUnit.update({ where: { id }, data });
      await audit({ actorId: user.id, action: "update", entity: "VehicleUnit", entityId: id, summary: `Updated ${u.chassisNo}`, before, after: u });
      revalidatePath("/admin/inventory");
      return { id };
    }
    const u = await db.vehicleUnit.create({ data: { ...data, status: "IN_STOCK" } });
    await audit({ actorId: user.id, action: "create", entity: "VehicleUnit", entityId: u.id, summary: `Added ${u.chassisNo} to stock` });
    revalidatePath("/admin/inventory");
    return { id: u.id };
  }, "Vehicle saved");
}

export async function reserveUnit(id: string, customerPhone: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("inventory.edit");
    const u = await db.vehicleUnit.findUniqueOrThrow({ where: { id } });
    if (u.status === "SOLD") throw new BusinessError("Already sold.");
    if (!customerPhone) {
      await db.vehicleUnit.update({ where: { id }, data: { status: "IN_STOCK", reservedForId: null } });
      await audit({ actorId: user.id, action: "update", entity: "VehicleUnit", entityId: id, summary: `Released reservation on ${u.chassisNo}` });
    } else {
      const c = await db.customer.findFirst({ where: { phone: customerPhone.replace(/\D/g, "").slice(-10) } });
      if (!c) throw new BusinessError("No customer with that mobile number. Add the customer first.");
      await db.vehicleUnit.update({ where: { id }, data: { status: "RESERVED", reservedForId: c.id } });
      await audit({ actorId: user.id, action: "update", entity: "VehicleUnit", entityId: id, summary: `Reserved ${u.chassisNo} for ${c.name}` });
    }
    revalidatePath("/admin/inventory");
  }, customerPhone ? "Reserved" : "Reservation released");
}

export async function reserveForm(form: FormData) {
  return reserveUnit(String(form.get("id")), String(form.get("phone") ?? ""));
}

export async function deleteUnit(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("inventory.edit");
    const u = await db.vehicleUnit.findUniqueOrThrow({ where: { id }, include: { sale: true, service: { select: { id: true } } } });
    if (u.sale || u.service.length) throw new BusinessError("This vehicle has a sale or service history and cannot be deleted.");
    await db.vehicleUnit.delete({ where: { id } });
    await audit({ actorId: user.id, action: "delete", entity: "VehicleUnit", entityId: id, summary: `Deleted ${u.chassisNo}`, before: u });
    revalidatePath("/admin/inventory");
  }, "Vehicle removed");
}
