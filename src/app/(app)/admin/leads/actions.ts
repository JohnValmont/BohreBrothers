"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { dateOnly } from "@/lib/core/dates";
import { phone } from "@/lib/validation";

const opt = (n: number) => z.string().trim().max(n).optional().transform((v) => v || null);
const STATUS = ["NEW", "CONTACTED", "TEST_DRIVE", "NEGOTIATION", "WON", "LOST"] as const;
const leadSchema = z.object({
  name: z.string().trim().min(2, "Name required").max(100), phone, email: z.union([z.string().email(), z.literal("")]).optional().transform((v) => v || null),
  city: opt(80), modelId: opt(40), type: z.enum(["ENQUIRY", "TEST_DRIVE", "CALLBACK"]),
  source: z.enum(["WEBSITE", "WALK_IN", "PHONE", "WHATSAPP", "REFERRAL", "SOCIAL"]), assignedToId: opt(40),
  nextFollowUp: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional(), message: opt(1000),
});

export async function addLead(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("leads.manage");
    const d = leadSchema.parse(Object.fromEntries(form.entries()));
    const lead = await db.lead.create({ data: { ...d, nextFollowUp: d.nextFollowUp ? dateOnly(d.nextFollowUp) : null, assignedToId: d.assignedToId ?? user.id } });
    await audit({ actorId: user.id, action: "create", entity: "Lead", entityId: lead.id, summary: `Lead ${lead.name} (${lead.source})` });
    revalidatePath("/admin/leads");
  }, "Lead added");
}

const logSchema = z.object({
  id: z.string().min(1), note: z.string().trim().min(2, "Write what happened").max(1000), status: z.enum(STATUS),
  nextFollowUp: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional(), lostReason: opt(200), assignedToId: opt(40),
});

export async function logActivity(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("leads.manage");
    const d = logSchema.parse(Object.fromEntries(form.entries()));
    const before = await db.lead.findUniqueOrThrow({ where: { id: d.id } });
    await db.$transaction([
      db.leadActivity.create({ data: { leadId: d.id, note: before.status !== d.status ? `[${before.status} → ${d.status}] ${d.note}` : d.note, author: user.name } }),
      db.lead.update({ where: { id: d.id }, data: { status: d.status, nextFollowUp: d.status === "WON" || d.status === "LOST" ? null : d.nextFollowUp ? dateOnly(d.nextFollowUp) : before.nextFollowUp, lostReason: d.status === "LOST" ? d.lostReason : null, ...(d.assignedToId ? { assignedToId: d.assignedToId } : {}) } }),
    ]);
    revalidatePath("/admin/leads");
  }, "Follow-up logged");
}
