"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { INDIAN_STATES, isValidGSTIN } from "@/lib/core/gst";
import { isValidPAN } from "@/lib/core/ids";
import { DEFAULT_TEMPLATE, parseTemplate, type TemplateConfig } from "@/lib/invoice-template";

const opt = (n: number) => z.string().trim().max(n).optional().transform((v) => v || null);
const agencySchema = z.object({
  name: z.string().trim().min(2).max(80), legalName: z.string().trim().min(2).max(120),
  gstin: z.string().trim().toUpperCase().refine(isValidGSTIN, "GSTIN is not valid (format or check digit)"),
  pan: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || isValidPAN(v), "PAN is not valid"),
  stateCode: z.string().refine((c) => INDIAN_STATES.some((s) => s.code === c), "Pick a state"),
  addressLine1: z.string().trim().min(3).max(150), addressLine2: opt(150), city: z.string().trim().min(2).max(60), pincode: z.string().regex(/^\d{6}$/, "6-digit PIN"),
  phone: z.string().regex(/^[6-9]\d{9}$/, "10-digit mobile"), whatsapp: opt(15), email: opt(120), website: opt(120),
  bankName: opt(80), bankAccount: opt(30), bankIfsc: z.string().trim().toUpperCase().optional().transform((v) => v || null).refine((v) => !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), "IFSC like SBIN0001234"),
  upiId: z.string().trim().optional().transform((v) => v || null).refine((v) => !v || /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(v), "UPI ID like name@bank"),
  mapEmbedUrl: z.string().trim().optional().transform((v) => v || null).refine((v) => !v || v.startsWith("https://www.google.com/maps/embed"), "Paste the Google Maps “Embed a map” src URL"),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z]{1,6}$/, "1–6 letters"),
  reminderDaysBefore: z.coerce.number().int().min(1).max(15),
  remindCustomers: z.string().optional().transform((v) => v === "on"),
});

export async function saveAgency(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("settings.manage");
    const d = agencySchema.parse(Object.fromEntries(form.entries()));
    if (d.gstin.slice(0, 2) !== d.stateCode) throw new BusinessError("The first two digits of the GSTIN must match the state code.");
    const stateName = INDIAN_STATES.find((s) => s.code === d.stateCode)!.name;
    const before = await db.agencyProfile.findUnique({ where: { id: 1 } });
    const after = await db.agencyProfile.update({ where: { id: 1 }, data: { ...d, stateName } });
    await audit({ actorId: user.id, action: "update", entity: "AgencyProfile", entityId: "1", summary: "Business profile updated", before, after });
    revalidatePath("/", "layout");
  }, "Business profile saved");
}

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const tplSchema = z.object({
  layout: z.enum(["classic", "minimal", "bold"]), primary: hex, accent: hex, font: z.enum(["Inter", "NotoSans"]), title: z.string().trim().min(2).max(40),
  logoDataUrl: z.string().max(210_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/).nullable().optional(),
  show: z.record(z.string(), z.boolean()), warrantyText: z.string().max(800), terms: z.array(z.string().max(300)).max(10), footerNote: z.string().max(200),
  signatureLabel: z.string().max(80), stampText: z.string().max(60),
});

export async function saveTemplate(args: { id?: string; name: string; isDefault: boolean; config: TemplateConfig }): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await assertPermission("templates.manage");
    const name = z.string().trim().min(2, "Name the template").max(60).parse(args.name);
    const config = parseTemplate(tplSchema.parse(args.config));
    const id = await db.$transaction(async (tx) => {
      if (args.isDefault) await tx.invoiceTemplate.updateMany({ data: { isDefault: false } });
      const t = args.id
        ? await tx.invoiceTemplate.update({ where: { id: args.id }, data: { name, config, ...(args.isDefault ? { isDefault: true } : {}) } })
        : await tx.invoiceTemplate.create({ data: { name, config, isDefault: args.isDefault } });
      if (!(await tx.invoiceTemplate.count({ where: { isDefault: true } }))) await tx.invoiceTemplate.update({ where: { id: t.id }, data: { isDefault: true } });
      await audit({ actorId: user.id, action: args.id ? "update" : "create", entity: "InvoiceTemplate", entityId: t.id, summary: `Template “${name}” saved` }, tx);
      return t.id;
    });
    revalidatePath("/admin/settings");
    return { id };
  }, "Template saved");
}

export async function duplicateTemplate(id: string): Promise<ActionResult> {
  return run(async () => {
    await assertPermission("templates.manage");
    const t = await db.invoiceTemplate.findUniqueOrThrow({ where: { id } });
    await db.invoiceTemplate.create({ data: { name: `${t.name} (copy)`, config: t.config ?? DEFAULT_TEMPLATE } });
    revalidatePath("/admin/settings");
  }, "Template duplicated");
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("templates.manage");
    const t = await db.invoiceTemplate.findUniqueOrThrow({ where: { id }, include: { _count: { select: { invoices: true } } } });
    if (t.isDefault) throw new BusinessError("Make another template the default first.");
    if (t._count.invoices) throw new BusinessError(`${t._count.invoices} invoice(s) use this template; it is kept so they reprint identically.`);
    await db.invoiceTemplate.delete({ where: { id } });
    await audit({ actorId: user.id, action: "delete", entity: "InvoiceTemplate", entityId: id, summary: `Deleted template “${t.name}”` });
    revalidatePath("/admin/settings");
  }, "Template deleted");
}
