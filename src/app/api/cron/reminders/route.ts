import { NextResponse } from "next/server";
import { env } from "@/lib/server/env";
import { safeEqual } from "@/lib/server/crypto";
import { runReminders } from "@/lib/server/services/reminders";

/**
 * Daily reminders for hosts that prefer an external scheduler (system cron, a platform cron, uptime pinger).
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/cron/reminders
 * The bundled worker (npm run worker) does the same thing in-process; running both is safe because
 * every reminder has a dedupe key.
 */
export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !safeEqual(token, env().CRON_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const result = await runReminders();
  return NextResponse.json({ ok: true, ...result, ms: Date.now() - started });
}
