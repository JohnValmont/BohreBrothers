import "server-only";
import { env } from "./env";
import { safeEqual } from "./crypto";

/** Scheduler endpoints authenticate with `Authorization: Bearer $CRON_SECRET` (constant-time compare). */
export function cronAuthorized(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return Boolean(token) && safeEqual(token, env().CRON_SECRET);
}
