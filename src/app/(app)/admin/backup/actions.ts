"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { audit } from "@/lib/server/audit";
import { backupDir, runBackupScript } from "@/lib/server/backups";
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
    if (!backupDir()) throw new BusinessError("Set BACKUP_DIR on the server to enable backups.");
    const r = await runBackupScript();
    await audit({ actorId: user.id, action: r.ok ? "backup" : "backup_failed", entity: "Backup", summary: r.ok ? "Manual backup completed" : `Manual backup failed: ${r.output.slice(-300)}` });
    if (!r.ok) throw new BusinessError("Backup failed. Check that pg_dump is installed and DATABASE_URL is reachable. Details are in the audit log.");
    revalidatePath("/admin/backup");
  }, "Backup completed");
}
