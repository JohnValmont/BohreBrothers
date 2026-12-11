import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileCheck2 } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { addDays, daysBetween, formatDateIN, todayIST, toISODate } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { Badge, Card, EmptyState, PageHeader, Pagination, Stat, Table, Td, Th } from "@/components/ui";
import { FormDialog } from "@/components/admin/form-dialog";
import { savePaperwork } from "./actions";

export const metadata = { title: "RTO, insurance & subsidy" };
const PAGE = 30;
const TABS = [["rto", "RTO pending"], ["insurance", "Insurance renewals (30 days)"], ["subsidy", "Subsidy claims"], ["all", "All sales"]] as const;

export default async function PaperworkPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const user = await requireUser("customers.view");
  const { tab = "rto", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const asOf = todayIST();
  const filters: Record<string, Prisma.SaleWhereInput> = {
    rto: { rtoStatus: { in: ["PENDING", "APPLIED"] } },
    insurance: { insuranceExpiry: { lte: addDays(asOf, 30) } },
    subsidy: { subsidyStatus: { in: ["PENDING", "CLAIMED", "REJECTED"] } },
    all: {},
  };
  const where = filters[tab] ?? filters.rto;
  const [rows, count, rto, ins, sub, subAmt] = await Promise.all([
    db.sale.findMany({ where, orderBy: tab === "insurance" ? { insuranceExpiry: "asc" } : { saleDate: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { id: true, name: true, phone: true } }, unit: { include: { model: { select: { name: true } } } } } }),
    db.sale.count({ where }),
    db.sale.count({ where: filters.rto }),
    db.sale.count({ where: filters.insurance }),
    db.sale.count({ where: filters.subsidy }),
    db.sale.aggregate({ where: { subsidyStatus: { in: ["PENDING", "CLAIMED"] } }, _sum: { subsidyAmount: true } }),
  ]);
  const edit = can(user.role, "customers.edit");
  const dv = (x: Date | null) => (x ? toISODate(x) : "");
  return (
    <>
      <PageHeader title="RTO, insurance & subsidy" description="Paperwork that follows every sale. Insurance renewals within 15 days also appear as reminders." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="RTO registration pending" value={String(rto)} tone={rto ? "warn" : "good"} />
        <Stat label="Insurance expiring ≤ 30 days / expired" value={String(ins)} tone={ins ? "warn" : undefined} />
        <Stat label="Subsidy claims open" value={String(sub)} sub={`${formatINR(subAmt._sum.subsidyAmount ?? 0)} receivable`} />
      </div>
      <nav className="mb-4 flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1" aria-label="Paperwork views">
        {TABS.map(([k, l]) => <Link key={k} href={`/admin/paperwork?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>{l}</Link>)}
      </nav>
      <Card>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Customer</Th><Th>Vehicle</Th><Th>Sold</Th><Th>RTO</Th><Th>Insurance</Th><Th>Subsidy</Th>{edit && <Th />}</tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.id}>
                <Td><Link href={`/admin/customers/${s.customer.id}`} className="font-medium hover:underline">{s.customer.name}</Link><span className="block text-xs text-ink-3 num">{s.customer.phone}</span></Td>
                <Td>{s.unit.model.name}<span className="block font-mono text-xs text-ink-3">{s.unit.chassisNo}</span></Td>
                <Td className="text-ink-2">{formatDateIN(s.saleDate)}<span className="block text-xs">{daysBetween(s.saleDate, asOf)} days ago</span></Td>
                <Td><Badge tone={s.rtoStatus === "REGISTERED" || s.rtoStatus === "NOT_REQUIRED" ? "good" : "warn"}>{s.rtoStatus.replace("_", " ").toLowerCase()}</Badge>{s.registrationNo && <span className="block font-mono text-xs">{s.registrationNo}</span>}</Td>
                <Td>{s.insurer ?? "—"}{s.insuranceExpiry && <span className={`block text-xs ${s.insuranceExpiry < asOf ? "text-bad" : "text-ink-3"}`}>{s.insuranceExpiry < asOf ? "expired " : "till "}{formatDateIN(s.insuranceExpiry)}</span>}</Td>
                <Td>{s.subsidyStatus === "NOT_APPLICABLE" ? "—" : <><Badge tone={s.subsidyStatus === "RECEIVED" ? "good" : s.subsidyStatus === "REJECTED" ? "bad" : "warn"}>{s.subsidyStatus.toLowerCase()}</Badge><span className="block text-xs text-ink-3">{s.subsidyScheme} {s.subsidyAmount ? formatINR(s.subsidyAmount) : ""}</span></>}</Td>
                {edit && <Td>
                  <FormDialog title={`Paperwork · ${s.customer.name}`} trigger="Update" triggerVariant="ghost" action={savePaperwork} fields={[
                    { name: "id", label: "", type: "hidden", defaultValue: s.id },
                    { name: "rtoStatus", label: "RTO status", type: "select", defaultValue: s.rtoStatus, options: [["NOT_REQUIRED", "Not required (low-speed)"], ["PENDING", "Pending"], ["APPLIED", "Applied"], ["REGISTERED", "Registered"]].map(([value, label]) => ({ value, label })) },
                    { name: "rtoAppliedOn", label: "Applied on", type: "date", defaultValue: dv(s.rtoAppliedOn) },
                    { name: "registrationNo", label: "Registration no.", defaultValue: s.registrationNo, placeholder: "MP07 AB 1234" },
                    { name: "insurer", label: "Insurer", defaultValue: s.insurer },
                    { name: "policyNo", label: "Policy no.", defaultValue: s.policyNo },
                    { name: "insuranceStart", label: "Insurance start", type: "date", defaultValue: dv(s.insuranceStart) },
                    { name: "insuranceExpiry", label: "Insurance expiry", type: "date", defaultValue: dv(s.insuranceExpiry) },
                    { name: "warrantyEnd", label: "Vehicle warranty till", type: "date", defaultValue: dv(s.warrantyEnd) },
                    { name: "batteryWarrantyEnd", label: "Battery warranty till", type: "date", defaultValue: dv(s.batteryWarrantyEnd) },
                    { name: "subsidyScheme", label: "Subsidy scheme", defaultValue: s.subsidyScheme },
                    { name: "subsidyAmount", label: "Subsidy amount ₹", defaultValue: s.subsidyAmount?.toFixed(2), inputMode: "decimal" },
                    { name: "subsidyStatus", label: "Subsidy status", type: "select", defaultValue: s.subsidyStatus, options: ["NOT_APPLICABLE", "PENDING", "CLAIMED", "RECEIVED", "REJECTED"].map((v) => ({ value: v, label: v.replace("_", " ").toLowerCase() })) },
                    { name: "subsidyClaimRef", label: "Claim reference", defaultValue: s.subsidyClaimRef },
                    { name: "notes", label: "Notes", type: "textarea", defaultValue: s.notes },
                  ]} />
                </Td>}
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState icon={<FileCheck2 className="size-5" />} title="All clear" description="Nothing pending in this list." />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/paperwork?tab=${tab}&page=${n}`} />
      </Card>
    </>
  );
}
