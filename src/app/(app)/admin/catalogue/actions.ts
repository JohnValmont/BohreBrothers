"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { money } from "@/lib/validation";

const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const dec = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, "Number like 2.5");
const schema = z.object({
  id: z.string().optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/, "Lowercase letters, digits and dashes"),
  name: z.string().trim().min(2).max(80), brand: z.string().trim().min(2).max(60),
  category: z.enum(["SCOOTER", "MOTORCYCLE", "LOW_SPEED", "CARGO", "THREE_WHEELER"]),
  taglineEn: z.string().trim().min(2).max(140), taglineHi: z.string().trim().min(2).max(140),
  descriptionEn: z.string().trim().min(10).max(2000), descriptionHi: z.string().trim().min(10).max(2000),
  basePrice: money, rangeKm: int(10, 1000), topSpeedKmph: int(10, 200), batteryKwh: dec, batteryType: z.string().trim().min(2).max(40),
  motorWatt: int(100, 20000), chargeHours: dec, warrantyYears: int(0, 10), batteryWarrantyYears: int(0, 10),
  colors: z.string().trim().min(3).transform((s, ctx) => {
    const out = s.split(/\n|,/).map((x) => x.trim()).filter(Boolean).map((x) => { const [name, hex] = x.split(/\s*[:=]\s*/); return { name: name?.trim(), hex: hex?.trim() }; });
    if (!out.length || out.some((c) => !c.name || !/^#[0-9a-fA-F]{6}$/.test(c.hex ?? ""))) { ctx.addIssue({ code: "custom", message: "One per line as Name: #RRGGBB" }); return z.NEVER; }
    return out;
  }),
  hsnCode: z.string().regex(/^\d{4,8}$/), gstRate: z.enum(["5", "12", "18", "28"]),
  registrationRequired: z.string().optional().transform((v) => v === "on"), published: z.string().optional().transform((v) => v === "on"), featured: z.string().optional().transform((v) => v === "on"),
  sortOrder: int(0, 999),
});

export async function saveModel(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("catalogue.manage");
    const { id, ...d } = schema.parse(Object.fromEntries(form.entries()));
    const m = id ? await db.vehicleModel.update({ where: { id }, data: d }) : await db.vehicleModel.create({ data: d });
    await audit({ actorId: user.id, action: id ? "update" : "create", entity: "VehicleModel", entityId: m.id, summary: `${id ? "Updated" : "Added"} model ${m.name}` });
    revalidatePath("/admin/catalogue"); revalidatePath("/en", "layout"); revalidatePath("/hi", "layout");
  }, "Model saved — website updated");
}
