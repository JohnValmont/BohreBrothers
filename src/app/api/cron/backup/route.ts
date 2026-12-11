import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/server/cron-auth";
import { performBackup } from "@/lib/server/backups";
import { audit } from "@/lib/server/audit";

// Vercel also builds this route (Hobby plan caps functions at 300 s). On Render the Node server has no such cap.
export const maxDuration = 300;

/**
 * Database backup for an external scheduler (the Render cron job) and for "Back up now" when the app's API runs on
 * a separate host. Needs pg_dump on this server, so it is served by the Docker image, not by serverless functions.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const r = await performBackup();
  const by = req.headers.get("x-backup-requested-by");
  await audit({
    actorId: by && /^[\w-]{1,64}$/.test(by) ? by : null,
    action: r.ok ? "backup" : "backup_failed",
    entity: "Backup",
    summary: r.ok ? `${by ? "Manual" : "Scheduled"} backup completed: ${r.uploaded.join(", ") || "kept on server disk"}` : `Backup failed: ${r.output.slice(-300)}`,
  }).catch(() => {});
  return NextResponse.json({ ok: r.ok, uploaded: r.uploaded, ms: Date.now() - started }, { status: r.ok ? 200 : 500 });
}
