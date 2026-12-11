"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { clientIp, createSession, destroySession, hashPassword, loginBlocked, recordLogin, verifyPassword } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { loginSchema } from "@/lib/validation";

export type LoginState = { error?: string } | null;

// Equalise timing for unknown emails so attackers cannot probe which accounts exist.
let dummyHash: Promise<string> | null = null;

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };
  const { email, password } = parsed.data;
  const ip = await clientIp();
  if (await loginBlocked(email, ip)) return { error: "Too many failed attempts. Try again in 15 minutes." };
  const user = await db.user.findUnique({ where: { email } });
  const ok = user?.active ? await verifyPassword(user.passwordHash, password) : (await verifyPassword(await (dummyHash ??= hashPassword("x-dummy-x")), password), false);
  await recordLogin(email, ip, !!ok);
  if (!user || !ok) return { error: "Email or password is incorrect." };
  await createSession(user.id);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ actorId: user.id, action: "login", entity: "User", entityId: user.id, summary: `${user.name} signed in` });
  const next = String(form.get("next") ?? "");
  redirect(next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
