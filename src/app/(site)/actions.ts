"use server";

import { db } from "@/lib/server/db";
import { clientIp } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { enquirySchema, fieldErrors } from "@/lib/validation";
import { dateOnly } from "@/lib/core/dates";

export type EnquiryState = { ok: boolean; error?: string; fields?: Record<string, string> } | null;

export async function submitEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const parsed = enquirySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === "website")) return { ok: true }; // honeypot: pretend success
    return { ok: false, fields: fieldErrors(parsed.error) };
  }
  const ip = await clientIp();
  if (!rateLimit(`enquiry:${ip}`, 5, 10 * 60_000)) return { ok: false, error: "Too many requests. Please call us instead." };
  const d = parsed.data;
  const model = d.modelId ? await db.vehicleModel.findFirst({ where: { id: d.modelId, published: true }, select: { id: true, name: true } }) : null;
  const lead = await db.lead.create({
    data: {
      name: d.name, phone: d.phone, city: d.city, modelId: model?.id, type: d.type, message: d.message, locale: d.locale,
      preferredDate: d.preferredDate ? dateOnly(d.preferredDate) : null, source: "WEBSITE", nextFollowUp: new Date(),
    },
  });
  await db.notification.create({
    data: {
      kind: "NEW_LEAD", title: d.type === "TEST_DRIVE" ? "New test-ride booking" : "New website enquiry",
      body: `${d.name} (${d.phone})${model ? ` · ${model.name}` : ""}${d.preferredDate ? ` · ${d.preferredDate}` : ""}`,
      link: `/admin/leads?focus=${lead.id}`, dedupeKey: `lead:${lead.id}`,
    },
  });
  return { ok: true };
}
