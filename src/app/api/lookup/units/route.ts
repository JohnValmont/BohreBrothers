import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user || !can(user.role, "inventory.view")) return NextResponse.json([], { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toUpperCase().slice(0, 40);
  const rows = await db.vehicleUnit.findMany({
    where: { status: { in: ["IN_STOCK", "RESERVED"] }, ...(q ? { OR: [{ chassisNo: { contains: q } }, { motorNo: { contains: q } }, { batteryNo: { contains: q } }, { model: { name: { contains: q, mode: "insensitive" } } }, { color: { contains: q, mode: "insensitive" } }] } : {}) },
    orderBy: { purchaseDate: "asc" }, take: 15,
    include: { model: true, variant: true },
  });
  return NextResponse.json(rows.map((u) => ({
    id: u.id, chassisNo: u.chassisNo, motorNo: u.motorNo, batteryNo: u.batteryNo, chargerNo: u.chargerNo, color: u.color, status: u.status, reservedForId: u.reservedForId,
    model: u.model.name, variant: u.variant?.name ?? null, category: u.model.category, hsn: u.model.hsnCode, gstRate: u.model.gstRate.toString(),
    price: (u.variant?.price ?? u.model.basePrice).toFixed(0), registrationRequired: u.model.registrationRequired,
  })));
}
