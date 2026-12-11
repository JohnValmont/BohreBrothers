import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { audit, snapshot } from "@/lib/server/audit";
import { fileResponse } from "@/lib/server/export";
import { istDateString } from "@/lib/core/dates";

/**
 * Portable JSON copy of business data for inspection or migration. Not the disaster-recovery path
 * (that is the pg_dump backup). Password hashes, sessions, KYC ciphertext and blind indexes are left out.
 */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!can(user.role, "backup.manage")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const [agency, users, categories, models, variants, suppliers, purchases, units, customers, sales, invoices, items, payments, allocations, plans, installments, transactions, leads, activities, service, quotations, attendance, commissions, templates] = await Promise.all([
    db.agencyProfile.findMany(), db.user.findMany({ select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true } }), db.category.findMany(),
    db.vehicleModel.findMany(), db.modelVariant.findMany(), db.supplier.findMany(), db.purchase.findMany(), db.vehicleUnit.findMany(), db.customer.findMany(),
    db.sale.findMany(), db.invoice.findMany(), db.invoiceItem.findMany(), db.payment.findMany(), db.paymentAllocation.findMany(), db.emiPlan.findMany(), db.emiInstallment.findMany(),
    db.transaction.findMany(), db.lead.findMany(), db.leadActivity.findMany(), db.serviceRecord.findMany(), db.quotation.findMany(), db.attendance.findMany(), db.commission.findMany(), db.invoiceTemplate.findMany(),
  ]);
  const body = snapshot({ format: "bohre-ev-snapshot", version: 1, exportedAt: new Date().toISOString(), note: "KYC numbers and passwords are excluded.", data: { agency, users, categories, models, variants, suppliers, purchases, units, customers, sales, invoices, items, payments, allocations, plans, installments, transactions, leads, activities, service, quotations, attendance, commissions, templates } });
  await audit({ actorId: user.id, action: "export", entity: "Backup", summary: "Downloaded JSON data snapshot" });
  return fileResponse(Buffer.from(JSON.stringify(body)), `bohre-snapshot-${istDateString()}.json`, "json");
}
