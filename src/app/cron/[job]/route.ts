import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/server/cron-auth";
import { runReminders } from "@/lib/server/services/reminders";
import { performBackup } from "@/lib/server/backups";
import { audit } from "@/lib/server/audit";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Scheduled jobs for Vercel Cron (vercel.json), which calls GET with `Authorization: Bearer $CRON_SECRET`.
 * Lives outside /api on purpose: /api is proxied to the API server, and a sleeping free-plan server could make the
 * proxied request time out. Reminders run right here (they only need the database). Backups need pg_dump, so they
 * are handed to the API server (API_ORIGIN), retrying while it wakes up.
 */
export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { job } = await params;
  const started = Date.now();

  if (job === "reminders") {
    const r = await runReminders();
    return NextResponse.json({ ok: true, ...r, ms: Date.now() - started });
  }

  if (job === "backup") {
    const api = process.env.API_ORIGIN;
    if (!api) {
      const r = await performBackup();
      await audit({ action: r.ok ? "backup" : "backup_failed", entity: "Backup", summary: r.ok ? `Scheduled backup completed: ${r.uploaded.join(", ") || "kept on server disk"}` : `Scheduled backup failed: ${r.output.slice(-300)}` }).catch(() => {});
      return NextResponse.json({ ok: r.ok, uploaded: r.uploaded, ms: Date.now() - started }, { status: r.ok ? 200 : 500 });
    }
    // A free Render instance sleeps when idle and takes up to a minute to start: keep trying for ~4 minutes.
    let last = "";
    while (Date.now() - started < 240_000) {
      try {
        const res = await fetch(new URL("/api/cron/backup", api), {
          method: "POST",
          headers: { Authorization: `Bearer ${env().CRON_SECRET}` },
          signal: AbortSignal.timeout(Math.max(10_000, 270_000 - (Date.now() - started))),
        });
        const body = await res.text();
        if (res.ok) return new NextResponse(body, { status: 200, headers: { "Content-Type": "application/json" } });
        last = `HTTP ${res.status}: ${body.slice(0, 200)}`;
        // Our route always answers JSON with "ok"; anything else (502/503 pages) means the server is still starting.
        if (res.status < 500 || /"ok"\s*:/.test(body)) break;
      } catch (e) {
        last = (e as Error).message;
      }
      await new Promise((r) => setTimeout(r, 15_000));
    }
    return NextResponse.json({ ok: false, error: `API server did not complete the backup (${last})` }, { status: 502 });
  }

  return NextResponse.json({ error: "Unknown job" }, { status: 404 });
}
