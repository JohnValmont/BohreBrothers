import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user || !can(user.role, "customers.view")) return NextResponse.json([], { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  const id = req.nextUrl.searchParams.get("id");
  const rows = await db.customer.findMany({
    where: id ? { id } : q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || q } }] } : {},
    orderBy: { updatedAt: "desc" }, take: 12,
    select: { id: true, name: true, phone: true, city: true, stateCode: true },
  });
  return NextResponse.json(rows);
}
