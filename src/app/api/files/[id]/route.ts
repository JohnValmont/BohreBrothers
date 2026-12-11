import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { readStored } from "@/lib/server/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const allowed = doc.transactionId ? can(user.role, "finance.view") : can(user.role, "customers.view");
  if (!allowed) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const buf = await readStored(doc.storageKey);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": doc.mime, "Content-Disposition": `inline; filename="${doc.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
