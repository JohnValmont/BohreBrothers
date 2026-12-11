import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { audit } from "@/lib/server/audit";
import { BACKUP_NAME, openBackup } from "@/lib/server/backups";

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!can(user.role, "backup.manage")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { name } = await params;
  const file = BACKUP_NAME.test(name) ? await openBackup(name) : null;
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await audit({ actorId: user.id, action: "export", entity: "Backup", summary: `Downloaded backup ${name}` });
  return new Response(file.body, {
    headers: { "Content-Type": "application/octet-stream", ...(file.size ? { "Content-Length": String(file.size) } : {}), "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
