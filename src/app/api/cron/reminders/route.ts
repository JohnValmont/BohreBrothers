import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/server/cron-auth";
import { runReminders } from "@/lib/server/services/reminders";

/**
 * Daily reminders for hosts that prefer an external scheduler (Render cron job, system cron, uptime pinger).
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/cron/reminders
 * The bundled worker (npm run worker) does the same thing in-process; running both is safe because
 * every reminder has a dedupe key.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const result = await runReminders();
  return NextResponse.json({ ok: true, ...result, ms: Date.now() - started });
}
