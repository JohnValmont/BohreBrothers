"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { dateOnly } from "@/lib/core/dates";

const d = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional().transform((v) => (v ? dateOnly(v) : null));
const t = (n: number) => z.string().trim().max(n).optional().transform((v) => v || null);
const schema = z.object({
  id: z.string().min(1),
  insurer: t(120), policyNo: t(60), insuranceStart: d, insuranceExpiry: d,
  rtoStatus: z.enum(["NOT_REQUIRED", "PENDING", "APPLIED", "REGISTERED"]), rtoAppliedOn: d,
  registrationNo: z.string().trim().toUpperCase().max(15).optional().transform((v) => v || null)
    .refine((v) => !v || /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{1,4}$/.test(v) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v), "Registration like MP07 AB 1234"),
  warrantyEnd: d, batteryWarrantyEnd: d,
  subsidyScheme: t(120), subsidyAmount: z.union([z.string().regex(/^\d{1,9}(\.\d{1,2})?$/), z.literal("")]).optional().transform((v) => v || null),
  subsidyStatus: z.enum(["NOT_APPLICABLE", "PENDING", "CLAIMED", "RECEIVED", "REJECTED"]), subsidyClaimRef: t(60),
  notes: t(500),
});

export async function savePaperwork(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("customers.edit");
    const v = schema.parse(Object.fromEntries(form.entries()));
    const { id, ...data } = v;
    const before = await db.sale.findUniqueOrThrow({ where: { id } });
    const after = await db.sale.update({ where: { id }, data });
    await audit({ actorId: user.id, action: "update", entity: "Sale", entityId: id, summary: "Paperwork updated", before, after });
    revalidatePath("/admin/paperwork");
  }, "Paperwork updated");
}
