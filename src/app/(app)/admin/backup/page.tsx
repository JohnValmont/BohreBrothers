import { DatabaseBackup, Download, FileJson } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can, type Permission } from "@/lib/rbac";
import { listBackups } from "@/lib/server/backups";
import { IMPORT_TYPES } from "@/lib/server/import";
import { formatDateTimeIN } from "@/lib/core/dates";
import { Card, CardHeader, EmptyState, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { ActionButton } from "@/components/admin/form-dialog";
import { backupNow } from "./actions";
import { Importer } from "./importer";

export const metadata = { title: "Backup & import" };

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function BackupPage() {
  const user = await requireUser("backup.manage");
  const backups = await listBackups();
  const types = Object.entries(IMPORT_TYPES).filter(([, s]) => can(user.role, s.perm as Permission)).map(([value, s]) => ({ value, label: s.label, columns: s.columns }));
  return (
    <>
      <PageHeader title="Backup & import" description="Nightly database backups, a portable data snapshot, and bulk import from Excel or CSV." />
      <div className="grid gap-6">
        <Card>
          <CardHeader title="Database backups" description="A full PostgreSQL dump taken every night at 2:15 AM IST. With cloud storage the dumps go to the private backups folder of your bucket; otherwise they stay on the server disk, so copy them elsewhere." />
          <div className="flex flex-wrap gap-2 px-5 pb-4">
            {backups !== null && <ActionButton variant="accent" action={backupNow}><DatabaseBackup className="size-4" aria-hidden /> Back up now</ActionButton>}
          </div>
          {backups === null ? (
            <EmptyState icon={<DatabaseBackup className="size-5" />} title="Backups are not configured" description="Set S3_BUCKET (cloud storage) or BACKUP_DIR on the server and schedule the backup job (see docs/DEPLOYMENT.md). Until then, use the JSON snapshot or your host's database backups." />
          ) : backups.length ? (
            <Table>
              <thead><tr><Th>File</Th><Th>Taken</Th><Th align="right">Size</Th><Th /></tr></thead>
              <tbody>{backups.slice(0, 30).map((b) => (
                <tr key={b.name}><Td className="font-mono text-xs">{b.name}</Td><Td>{formatDateTimeIN(b.at)}</Td><Td align="right">{size(b.size)}</Td>
                  <Td><a className={buttonClass("ghost", "sm")} href={`/api/backup/file/${b.name}`}><Download className="size-4" aria-hidden /> Download</a></Td></tr>
              ))}</tbody>
            </Table>
          ) : <EmptyState icon={<DatabaseBackup className="size-5" />} title="No backups yet" description="The first one runs tonight, or press Back up now." />}
          <p className="border-t border-line px-5 py-3 text-xs text-ink-3">To restore, stop the app and run <code>scripts/restore.sh</code> with the dump file. Uploaded files and KYC numbers are encrypted: the same ENCRYPTION_KEY and HMAC_KEY are needed to read a restored backup, so store them safely and separately.</p>
        </Card>

        <Card>
          <CardHeader title="Data snapshot" description="Everything in one JSON file, for your records or moving to another system. Passwords and KYC numbers are excluded." />
          <div className="px-5 pb-5"><a className={buttonClass("secondary")} href="/api/backup/snapshot"><FileJson className="size-4" aria-hidden /> Download JSON snapshot</a></div>
          <CardHeader title="Excel exports" description="Ready-made sheets are on each page: Income & expenses, Customers, Inventory, EMI." />
        </Card>

        <Card>
          <CardHeader title="Import from Excel or CSV" description="Check a file first: every row is validated (mobile numbers, Aadhaar checksum, GSTIN, chassis duplicates, categories). Rows already in the system are skipped, so re-uploading the same file is safe." />
          <div className="px-5 pb-5"><Importer types={types} /></div>
        </Card>
      </div>
    </>
  );
}
