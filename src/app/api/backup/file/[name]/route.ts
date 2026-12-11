import { NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { audit } from "@/lib/server/audit";
import { BACKUP_NAME, backupDir } from "@/lib/server/backups";

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!can(user.role, "backup.manage")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { name } = await params;
  const dir = backupDir();
  if (!dir || !BACKUP_NAME.test(name)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const file = path.join(dir, name);
  const st = await stat(file).catch(() => null);
  if (!st?.isFile()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await audit({ actorId: user.id, action: "export", entity: "Backup", summary: `Downloaded backup ${name}` });
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(st.size), "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
