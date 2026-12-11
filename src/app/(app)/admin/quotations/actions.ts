"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db, nextCounter } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { quoteTotals, type QuoteItem } from "@/lib/server/services/quotation";
import { addDays, financialYear, todayIST } from "@/lib/core/dates";
import { D, toMoneyString } from "@/lib/core/money";
import { phone, optionalMoney } from "@/lib/validation";

const schema = z.object({
  name: z.string().trim().min(2, "Name required").max(100), phone,
  vehicle: z.string().min(1, "Pick a model"), color: z.string().trim().max(40).optional(), discount: optionalMoney,
  helmet: z.string().optional(), charger: z.string().optional(), warranty: z.string().optional(),
  insurance: optionalMoney, rto: optionalMoney, validDays: z.coerce.number().int().min(1).max(60), notes: z.string().trim().max(500).optional(),
});

export async function createQuotation(form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await assertPermission("quotations.manage");
    const d = schema.parse(Object.fromEntries(form.entries()));
    const [modelId, variantId] = d.vehicle.split(":");
    const model = await db.vehicleModel.findUnique({ where: { id: modelId }, include: { variants: true } });
    if (!model) throw new BusinessError("Model not found.");
    const variant = variantId ? model.variants.find((v) => v.id === variantId) : undefined;
    const items: QuoteItem[] = [{ kind: "VEHICLE", description: `${model.name}${variant ? ` ${variant.name}` : ""}`, details: d.color ? `Colour: ${d.color}` : undefined, hsn: model.hsnCode, qty: "1", rate: (variant?.price ?? model.basePrice).toFixed(2), discount: d.discount ?? "0", gstRate: model.gstRate.toFixed(0) }];
    if (d.helmet) items.push({ kind: "ACCESSORY", description: "ISI-marked helmet", hsn: "65061010", qty: "1", rate: "1299", gstRate: "18" });
    if (d.charger) items.push({ kind: "CHARGER", description: "Extra portable charger", hsn: "85044030", qty: "1", rate: "4500", gstRate: "18" });
    if (d.warranty) items.push({ kind: "SERVICE", description: "Extended warranty (2 years)", hsn: "998719", qty: "1", rate: "2500", gstRate: "18" });
    if (d.insurance) items.push({ kind: "INSURANCE", description: "Insurance (estimate)", qty: "1", rate: d.insurance, gstRate: "0" });
    if (d.rto && model.registrationRequired) items.push({ kind: "REGISTRATION", description: "RTO registration & HSRP (estimate)", qty: "1", rate: d.rto, gstRate: "0" });
    const t = quoteTotals(items);
    const today = todayIST();
    const id = await db.$transaction(async (tx) => {
      const fy = financialYear(today);
      const n = await nextCounter(tx, `quotation:${fy}`);
      const customer = await tx.customer.findFirst({ where: { phone: d.phone }, select: { id: true } });
      const q = await tx.quotation.create({
        data: { number: `QT/${fy}/${String(n).padStart(4, "0")}`, name: d.name, phone: d.phone, customerId: customer?.id, items, subtotal: toMoneyString(t.subtotal.plus(t.nonTaxable)), gstTotal: toMoneyString(D(t.cgst).plus(t.sgst).plus(t.igst)), total: toMoneyString(t.total), validUntil: addDays(today, d.validDays), notes: d.notes || null },
      });
      await audit({ actorId: user.id, action: "create", entity: "Quotation", entityId: q.id, summary: `${q.number} for ${q.name} — ₹${q.total}` }, tx);
      return q.id;
    });
    revalidatePath("/admin/quotations");
    return { id };
  }, "Quotation created");
}
