import "server-only";
import { hash, verify } from "@node-rs/argon2";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, type Permission, type Role } from "@/lib/rbac";
import { db } from "./db";
import { randomToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "bb_session";
const SESSION_DAYS = 7;
const RENEW_WHEN_DAYS_LEFT = 3;

// OWASP-recommended argon2id parameters (19 MiB, 2 iterations).
export const hashPassword = (pw: string) => hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (h: string, pw: string) => verify(h, pw).catch(() => false);

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

export async function createSession(userId: string) {
  const token = randomToken();
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.session.create({
    data: { id: sha256(token), userId, expiresAt, ip: await clientIp(), userAgent: h.get("user-agent")?.slice(0, 250) },
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
    path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export type SessionUser = { id: string; name: string; email: string; role: Role };

/** Current user, or null. Cached per request. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || !s.user.active) return null;
  if (s.expiresAt.getTime() - Date.now() < RENEW_WHEN_DAYS_LEFT * 86400000) {
    await db.session.update({ where: { id: s.id }, data: { expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000) } }).catch(() => {});
  }
  return { id: s.user.id, name: s.user.name, email: s.user.email, role: s.user.role };
});

/** For pages: redirect to login when signed out, to /admin when the role lacks the permission. */
export async function requireUser(perm?: Permission): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  if (perm && !can(u.role, perm)) redirect("/admin?denied=" + encodeURIComponent(perm));
  return u;
}

export class AuthError extends Error {
  constructor(public status: 401 | 403, msg: string) { super(msg); }
}

/** For server actions and route handlers: throw instead of redirecting. */
export async function assertPermission(perm: Permission): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new AuthError(401, "Please sign in again.");
  if (!can(u.role, perm)) throw new AuthError(403, "You do not have permission to do this.");
  return u;
}

// ── brute-force protection: DB-backed so it holds across instances ──
const WINDOW_MIN = 15;
const MAX_FAILS_PER_ACCOUNT = 5;
const MAX_FAILS_PER_IP = 20;

export async function loginBlocked(email: string, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MIN * 60000);
  const [acct, byIp] = await Promise.all([
    db.loginAttempt.count({ where: { key: `e:${email}`, success: false, createdAt: { gte: since } } }),
    db.loginAttempt.count({ where: { key: `ip:${ip}`, success: false, createdAt: { gte: since } } }),
  ]);
  return acct >= MAX_FAILS_PER_ACCOUNT || byIp >= MAX_FAILS_PER_IP;
}

export async function recordLogin(email: string, ip: string, success: boolean) {
  await db.loginAttempt.createMany({ data: [{ key: `e:${email}`, success }, { key: `ip:${ip}`, success }] });
}
