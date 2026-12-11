import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, Wrench } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { addDays, formatDateIN, todayIST, toISODate } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { Badge, Card, EmptyState, Input, PageHeader, Pagination, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { saveService } from "./actions";

export const metadata = { title: "Service & battery" };
const PAGE = 30;
const lbl = (s: string) => s.replace("_", " ").toLowerCase();

export default async function ServicePage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string }> }) {
  await requireUser("service.manage");
  const { view = "jobs", q = "", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const asOf = todayIST();
  const term = q.trim();
  const search: Prisma.ServiceRecordWhereInput = term ? { OR: [{ unit: { chassisNo: { contains: term.toUpperCase() } } }, { customer: { name: { contains: term, mode: "insensitive" } } }, { customer: { phone: { contains: term.replace(/\D/g, "") || term } } }] } : {};
  const where: Prisma.ServiceRecordWhereInput = view === "due" ? { ...search, nextServiceDate: { gte: asOf, lte: addDays(asOf, 14) } } : view === "battery" ? { ...search, batteryHealthPct: { lt: 80 } } : search;
  const [rows, count, open, due, weak, monthRevenue] = await Promise.all([
    db.serviceRecord.findMany({ where, orderBy: view === "due" ? { nextServiceDate: "asc" } : view === "battery" ? { batteryHealthPct: "asc" } : { serviceDate: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { unit: { include: { model: { select: { name: true } } } }, customer: { select: { id: true, name: true, phone: true } } } }),
    db.serviceRecord.count({ where }),
    db.serviceRecord.count({ where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] } } }),
    db.serviceRecord.count({ where: { nextServiceDate: { gte: asOf, lte: addDays(asOf, 14) } } }),
    db.serviceRecord.count({ where: { batteryHealthPct: { lt: 80 } } }),
    db.serviceRecord.aggregate({ where: { status: "COMPLETED", serviceDate: { gte: new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), 1)) } }, _sum: { charge: true } }),
  ]);
  const fields = (r?: (typeof rows)[number]): FieldSpec[] => [
    ...(r ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: r.id }] : []),
    { name: "chassis", label: "Chassis no.", required: true, defaultValue: r?.unit.chassisNo, hint: "Find it on the invoice or the sold register" },
    { name: "type", label: "Type", type: "select", defaultValue: r?.type ?? "FREE", options: ["FREE", "PAID", "WARRANTY", "BATTERY_CHECK"].map((v) => ({ value: v, label: lbl(v) })) },
    { name: "status", label: "Status", type: "select", defaultValue: r?.status ?? "COMPLETED", options: ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((v) => ({ value: v, label: lbl(v) })) },
    { name: "serviceDate", label: "Service date", type: "date", required: true, defaultValue: r ? toISODate(r.serviceDate) : toISODate(asOf) },
    { name: "odometerKm", label: "Odometer (km)", inputMode: "numeric", defaultValue: r?.odometerKm?.toString() },
    { name: "batteryHealthPct", label: "Battery health (SoH %)", inputMode: "numeric", defaultValue: r?.batteryHealthPct?.toString(), hint: "From the BMS/diagnostic tool; below 80% is flagged" },
    { name: "charge", label: "Charge ₹", inputMode: "decimal", defaultValue: r?.charge.toFixed(2) ?? "", hint: "Completed paid jobs post to Service income" },
    { name: "nextServiceDate", label: "Next service due", type: "date", defaultValue: r?.nextServiceDate ? toISODate(r.nextServiceDate) : toISODate(addDays(asOf, 90)) },
    { name: "complaint", label: "Complaint", type: "textarea", defaultValue: r?.complaint },
    { name: "workDone", label: "Work done", type: "textarea", defaultValue: r?.workDone },
  ];
  return (
    <>
      <PageHeader title="Service & battery health" description="Job cards, warranty work and battery state-of-health per vehicle. Service due within 3 days appears as a reminder."
        actions={<FormDialog title="New service job" trigger="New job" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} fields={fields()} action={saveService} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Open jobs" value={String(open)} />
        <Stat label="Service due in 14 days" value={String(due)} tone={due ? "warn" : undefined} />
        <Stat label="Batteries below 80% health" value={String(weak)} tone={weak ? "bad" : "good"} />
        <Stat label="Service revenue this month" value={formatINR(monthRevenue._sum.charge ?? 0)} />
      </div>
      <nav className="mb-4 flex gap-1 rounded-xl bg-surface-2 p-1" aria-label="Service views">
        {[["jobs", "All jobs"], ["due", "Due soon"], ["battery", "Weak batteries"]].map(([k, l]) => <Link key={k} href={`/admin/service?view=${k}`} aria-current={view === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm ${view === k ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>{l}</Link>)}
      </nav>
      <Card>
        <form className="border-b border-line p-4" role="search"><input type="hidden" name="view" value={view} /><Input name="q" defaultValue={q} placeholder="Chassis, customer or mobile…" aria-label="Search service" className="max-w-sm" /></form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Date</Th><Th>Customer</Th><Th>Vehicle</Th><Th>Type</Th><Th align="right">Odometer</Th><Th align="right">Battery SoH</Th><Th align="right">Charge</Th><Th>Next due</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <Td className="text-ink-2">{formatDateIN(r.serviceDate)}</Td>
                <Td><Link href={`/admin/customers/${r.customer.id}`} className="font-medium hover:underline">{r.customer.name}</Link><span className="block text-xs text-ink-3 num">{r.customer.phone}</span></Td>
                <Td>{r.unit.model.name}<span className="block font-mono text-xs text-ink-3">{r.unit.chassisNo}</span></Td>
                <Td>{lbl(r.type)}</Td>
                <Td align="right" className="num">{r.odometerKm?.toLocaleString("en-IN") ?? "—"}</Td>
                <Td align="right">{r.batteryHealthPct != null ? <Badge tone={r.batteryHealthPct < 70 ? "bad" : r.batteryHealthPct < 80 ? "warn" : "good"}>{r.batteryHealthPct}%</Badge> : "—"}</Td>
                <Td align="right" className="num">{Number(r.charge) ? formatINR(r.charge) : "—"}</Td>
                <Td className="text-ink-2">{r.nextServiceDate ? formatDateIN(r.nextServiceDate) : "—"}</Td>
                <Td><Badge tone={r.status === "COMPLETED" ? "good" : r.status === "CANCELLED" ? "neutral" : "info"}>{lbl(r.status)}</Badge></Td>
                <Td><FormDialog title="Edit service job" trigger="Edit" triggerVariant="ghost" fields={fields(r)} action={saveService} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState icon={<Wrench className="size-5" />} title="No service records here" />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/service?view=${view}&q=${encodeURIComponent(q)}&page=${n}`} />
      </Card>
    </>
  );
}
