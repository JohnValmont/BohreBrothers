"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertPermission, hashPassword } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { dateOnly, todayIST } from "@/lib/core/dates";
import { postExpense } from "@/lib/server/services/ledger";

const password = z.string().min(10, "At least 10 characters").max(128).regex(/[A-Za-z]/, "Include a letter").regex(/\d/, "Include a digit");
const userSchema = z.object({
  id: z.string().optional(), name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(15).optional().transform((v) => v || null), role: z.enum(["OWNER", "MANAGER", "ACCOUNTANT", "STAFF"]),
  commissionPct: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, "Like 1 or 1.5"), active: z.string().optional().transform((v) => v === "on"),
  password: z.union([password, z.literal("")]).optional(),
});

export async function saveUser(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertPermission("staff.manage");
    const { id, password: pw, ...d } = userSchema.parse(Object.fromEntries(form.entries()));
    if (!id && !pw) throw new BusinessError("Set an initial password for the new user.");
    if (id === me.id && (!d.active || d.role !== me.role)) throw new BusinessError("You cannot change your own role or deactivate yourself.");
    if (d.role === "OWNER" && me.role !== "OWNER") throw new BusinessError("Only an owner can create or promote owners.");
    const data = { ...d, ...(pw ? { passwordHash: await hashPassword(pw) } : {}) };
    const u = id ? await db.user.update({ where: { id }, data }) : await db.user.create({ data: { ...data, passwordHash: data.passwordHash! } });
    if (id && (pw || !d.active)) await db.session.deleteMany({ where: { userId: id } }); // force re-login after password reset / deactivation
    await audit({ actorId: me.id, action: id ? "update" : "create", entity: "User", entityId: u.id, summary: `${id ? "Updated" : "Created"} ${u.email} (${u.role}${u.active ? "" : ", inactive"})${pw ? ", password set" : ""}` });
    revalidatePath("/admin/staff");
  }, "User saved");
}

export async function markAttendance(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertPermission("attendance.self");
    const userId = String(form.get("userId") || me.id);
    if (userId !== me.id) await assertPermission("staff.manage");
    const status = z.enum(["PRESENT", "ABSENT", "HALF_DAY", "LEAVE"]).parse(form.get("status"));
    const date = form.get("date") ? dateOnly(String(form.get("date"))) : todayIST();
    const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date());
    const existing = await db.attendance.findUnique({ where: { userId_date: { userId, date } } });
    await db.attendance.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, status, checkIn: status === "PRESENT" || status === "HALF_DAY" ? now : null },
      update: { status, ...(existing?.checkIn && !existing.checkOut && form.get("checkout") ? { checkOut: now } : {}) },
    });
    revalidatePath("/admin/staff");
  }, "Attendance saved");
}

export async function payCommission(id: string): Promise<ActionResult> {
  return run(async () => {
    const me = await assertPermission("staff.manage");
    const c = await db.commission.findUniqueOrThrow({ where: { id }, include: { user: true } });
    if (c.paid) throw new BusinessError("Already paid.");
    await db.$transaction(async (tx) => {
      await tx.commission.update({ where: { id }, data: { paid: true, paidOn: todayIST() } });
      await postExpense(tx, { category: "Commission Paid", amount: c.amount.toFixed(2), date: todayIST(), mode: "CASH", sourceType: "COMMISSION", sourceId: id, party: c.user.name, createdById: me.id });
      await audit({ actorId: me.id, action: "update", entity: "Commission", entityId: id, summary: `Paid commission ₹${c.amount} to ${c.user.name}` }, tx);
    });
    revalidatePath("/admin/staff");
  }, "Commission paid and posted as expense");
}
