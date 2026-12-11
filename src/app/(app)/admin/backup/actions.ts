"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { audit } from "@/lib/server/audit";
import { backupsEnabled, performBackup } from "@/lib/server/backups";
import { env } from "@/lib/server/env";
import { IMPORT_TYPES, ImportFileError, runImport, type ImportReport, type ImportType } from "@/lib/server/import";
import type { Permission } from "@/lib/rbac";

export async function importFile(form: FormData): Promise<ActionResult<ImportReport>> {
  return run(async () => {
    const type = String(form.get("type")) as ImportType;
    const spec = IMPORT_TYPES[type];
    if (!spec) throw new BusinessError("Pick what you are importing.");
    const user = await assertPermission(spec.perm as Permission);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new BusinessError("Choose a file.");
    const commit = form.get("commit") === "1";
    try {
      const report = await runImport(type, Buffer.from(await file.arrayBuffer()), file.name, user, commit);
      if (report.imported) revalidatePath("/admin", "layout");
      return report;
    } catch (e) {
      if (e instanceof ImportFileError) throw new BusinessError(e.message);
      throw e;
    }
  });
}

export async function backupNow(): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("backup.manage");
    const api = process.env.API_ORIGIN;
    if (api) {
      // Pages run on a serverless host without pg_dump: ask the API server (which audits the run) to take it.
      const res = await fetch(new URL("/api/cron/backup", api), {
        method: "POST",
        headers: { Authorization: `Bearer ${env().CRON_SECRET}`, "x-backup-requested-by": user.id },
        signal: AbortSignal.timeout(280_000),
      }).catch(() => null);
      if (!res?.ok) throw new BusinessError("Backup failed on the API server. Details are in the audit log.");
    } else {
      if (!backupsEnabled()) throw new BusinessError("Set BACKUP_DIR or S3_BUCKET on the server to enable backups.");
      const r = await performBackup();
      await audit({ actorId: user.id, action: r.ok ? "backup" : "backup_failed", entity: "Backup", summary: r.ok ? `Manual backup completed${r.uploaded.length ? `: ${r.uploaded.join(", ")}` : ""}` : `Manual backup failed: ${r.output.slice(-300)}` });
      if (!r.ok) throw new BusinessError("Backup failed. Check that pg_dump is installed and the database is reachable. Details are in the audit log.");
    }
    revalidatePath("/admin/backup");
  }, "Backup completed");
}
