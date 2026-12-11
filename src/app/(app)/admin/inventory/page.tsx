import Link from "next/link";
import type { Prisma, UnitStatus } from "@prisma/client";
import { Bike, Plus } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { daysBetween, formatDateIN, todayIST, toISODate } from "@/lib/core/dates";
import { D, formatINR } from "@/lib/core/money";
import { Badge, Card, EmptyState, Input, PageHeader, Pagination, Select, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { ActionButton, FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { deleteUnit, reserveForm, saveUnit } from "./actions";

export const metadata = { title: "Inventory" };
const PAGE = 30;

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; status?: string; model?: string; from?: string; to?: string; page?: string }> }) {
  const user = await requireUser("inventory.view");
  const sp = await searchParams;
  const view = sp.view === "sold" ? "sold" : "stock";
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const edit = can(user.role, "inventory.edit");
  const [models, suppliers, summary] = await Promise.all([
    db.vehicleModel.findMany({ orderBy: { sortOrder: "asc" }, include: { variants: true } }),
    db.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.vehicleUnit.groupBy({ by: ["status"], _count: true, _sum: { purchasePrice: true } }),
  ]);
  const stat = (s: UnitStatus) => summary.find((x) => x.status === s);
  const asOf = todayIST();
  const unitFields = (u?: { id: string; modelId: string; variantId: string | null; color: string; chassisNo: string; motorNo: string; batteryNo: string; chargerNo: string | null; purchasePrice: Prisma.Decimal; supplierId: string | null; purchaseDate: Date; notes: string | null }): FieldSpec[] => [
    ...(u ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: u.id }] : []),
    { name: "modelId", label: "Model", type: "select", required: true, defaultValue: u?.modelId, options: models.map((m) => ({ value: m.id, label: m.name })) },
    { name: "variantId", label: "Variant", type: "select", defaultValue: u?.variantId, options: [{ value: "", label: "Standard / none" }, ...models.flatMap((m) => m.variants.map((v) => ({ value: v.id, label: `${m.name} · ${v.name}` })))] },
    { name: "color", label: "Colour", required: true, defaultValue: u?.color },
    { name: "chassisNo", label: "Chassis / VIN", required: true, defaultValue: u?.chassisNo },
    { name: "motorNo", label: "Motor no.", required: true, defaultValue: u?.motorNo },
    { name: "batteryNo", label: "Battery no.", required: true, defaultValue: u?.batteryNo },
    { name: "chargerNo", label: "Charger no.", defaultValue: u?.chargerNo },
    { name: "purchasePrice", label: "Purchase price ₹ (ex-GST cost)", required: true, inputMode: "decimal", defaultValue: u?.purchasePrice.toFixed(2) },
    { name: "supplierId", label: "Supplier", type: "select", defaultValue: u?.supplierId, options: [{ value: "", label: "—" }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))] },
    { name: "purchaseDate", label: "Purchase date", type: "date", required: true, defaultValue: u ? toISODate(u.purchaseDate) : toISODate(asOf) },
    { name: "notes", label: "Notes", type: "textarea", defaultValue: u?.notes },
  ];
  const qs = (o: Record<string, string | number>) => `/admin/inventory?${new URLSearchParams({ view, q, status: sp.status ?? "", model: sp.model ?? "", from: sp.from ?? "", to: sp.to ?? "", ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <>
      <PageHeader title="Inventory" description="Every vehicle by chassis, motor, battery and charger number, from purchase to sale."
        actions={<>
          {can(user.role, "reports.export") && <a href={`/api/export/inventory?format=xlsx&view=${view}`} className={buttonClass("secondary")}>Excel</a>}
          {edit && <FormDialog title="Add vehicle to stock" trigger="Add vehicle" triggerIcon={<Plus className="size-4" />} fields={unitFields()} action={saveUnit} triggerClassName={buttonClass("accent")} />}
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="In stock" value={String(stat("IN_STOCK")?._count ?? 0)} sub={`cost ${formatINR(stat("IN_STOCK")?._sum.purchasePrice ?? 0)}`} />
        <Stat label="Reserved" value={String(stat("RESERVED")?._count ?? 0)} sub="booked, awaiting billing" />
        <Stat label="Sold (all time)" value={String(stat("SOLD")?._count ?? 0)} />
      </div>
      <nav className="mb-4 flex gap-1 rounded-xl bg-surface-2 p-1" aria-label="Inventory views">
        {(["stock", "sold"] as const).map((v) => (
          <Link key={v} href={`/admin/inventory?view=${v}`} aria-current={view === v ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm ${view === v ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>{v === "stock" ? "Stock" : "Sold-vehicle register"}</Link>
        ))}
      </nav>
      {view === "stock" ? <Stock /> : <Sold />}
    </>
  );

  async function Stock() {
    const where: Prisma.VehicleUnitWhereInput = {
      status: sp.status ? (sp.status as UnitStatus) : { in: ["IN_STOCK", "RESERVED"] },
      ...(sp.model ? { modelId: sp.model } : {}),
      ...(q ? { OR: [{ chassisNo: { contains: q.toUpperCase() } }, { motorNo: { contains: q.toUpperCase() } }, { batteryNo: { contains: q.toUpperCase() } }, { color: { contains: q, mode: "insensitive" } }] } : {}),
    };
    const [rows, count] = await Promise.all([
      db.vehicleUnit.findMany({ where, orderBy: { purchaseDate: "asc" }, skip: (page - 1) * PAGE, take: PAGE, include: { model: true, variant: true, supplier: { select: { name: true } } } }),
      db.vehicleUnit.count({ where }),
    ]);
    const reservedFor = await db.customer.findMany({ where: { id: { in: rows.map((r) => r.reservedForId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
    return (
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
          <input type="hidden" name="view" value="stock" />
          <Input name="q" defaultValue={q} placeholder="Chassis, motor, battery no. or colour…" aria-label="Search stock" className="max-w-sm" />
          <Select name="model" defaultValue={sp.model ?? ""} aria-label="Model" className="w-48"><option value="">All models</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="w-40"><option value="">In stock + reserved</option><option value="IN_STOCK">In stock</option><option value="RESERVED">Reserved</option><option value="SOLD">Sold</option></Select>
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Vehicle</Th><Th>Chassis / motor / battery</Th><Th>Supplier</Th><Th align="right">Cost</Th><Th align="right">List price</Th><Th>Age</Th><Th>Status</Th>{edit && <Th />}</tr></thead>
            <tbody>{rows.map((u) => {
              const age = daysBetween(u.purchaseDate, asOf);
              return (
                <tr key={u.id}>
                  <Td><span className="font-medium">{u.model.name}{u.variant ? ` ${u.variant.name}` : ""}</span><span className="block text-xs text-ink-3">{u.color}</span></Td>
                  <Td className="font-mono text-xs">{u.chassisNo}<span className="block text-ink-3">{u.motorNo} · {u.batteryNo}{u.chargerNo ? ` · ${u.chargerNo}` : ""}</span></Td>
                  <Td className="text-ink-2">{u.supplier?.name ?? "—"}</Td>
                  <Td align="right" className="num">{formatINR(u.purchasePrice)}</Td>
                  <Td align="right" className="num">{formatINR(u.variant?.price ?? u.model.basePrice)}</Td>
                  <Td>{age} d{age > 90 && u.status !== "SOLD" && <Badge tone="warn" className="ml-1">slow</Badge>}</Td>
                  <Td><Badge tone={u.status === "IN_STOCK" ? "good" : u.status === "RESERVED" ? "info" : "neutral"}>{u.status.replace("_", " ").toLowerCase()}</Badge>{u.reservedForId && <span className="block text-xs text-ink-3">for {reservedFor.find((c) => c.id === u.reservedForId)?.name}</span>}</Td>
                  {edit && <Td>
                    <div className="flex flex-wrap gap-1">
                      <FormDialog title={`Edit ${u.chassisNo}`} trigger="Edit" triggerVariant="ghost" fields={unitFields(u)} action={saveUnit} />
                      {u.status !== "SOLD" && <FormDialog title={u.status === "RESERVED" ? "Change or release reservation" : "Reserve for a customer"} trigger={u.status === "RESERVED" ? "Release" : "Reserve"} triggerVariant="ghost"
                        description="Enter the customer's mobile number. Leave it blank to release the vehicle back to stock." submitLabel="Save"
                        fields={[{ name: "id", label: "", type: "hidden", defaultValue: u.id }, { name: "phone", label: "Customer mobile", type: "tel", inputMode: "tel", full: true }]} action={reserveForm} />}
                      {u.status === "IN_STOCK" && <ActionButton variant="ghost" confirmText={`Delete ${u.chassisNo}? Only do this for a wrong entry.`} action={deleteUnit.bind(null, u.id)}>Delete</ActionButton>}
                    </div>
                  </Td>}
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState icon={<Bike className="size-5" />} title="No vehicles match" description="Add vehicles as they arrive from the supplier." />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => qs({ page: n })} />
      </Card>
    );
  }

  async function Sold() {
    const digits = q.replace(/\D/g, "");
    const where: Prisma.SaleWhereInput = {
      ...(sp.from || sp.to ? { saleDate: { ...(sp.from ? { gte: new Date(`${sp.from}T00:00:00Z`) } : {}), ...(sp.to ? { lte: new Date(`${sp.to}T00:00:00Z`) } : {}) } } : {}),
      ...(sp.model ? { unit: { modelId: sp.model } } : {}),
      ...(q ? { OR: [{ unit: { chassisNo: { contains: q.toUpperCase() } } }, { unit: { motorNo: { contains: q.toUpperCase() } } }, { customer: { name: { contains: q, mode: "insensitive" } } }, ...(digits.length >= 4 ? [{ customer: { phone: { contains: digits } } }] : []), { registrationNo: { contains: q.toUpperCase() } }, { invoice: { number: { contains: q, mode: "insensitive" } } }] } : {}),
    };
    const [rows, count] = await Promise.all([
      db.sale.findMany({ where, orderBy: { saleDate: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { id: true, name: true, phone: true } }, unit: { include: { model: true } }, invoice: { select: { id: true, number: true } }, emiPlan: { select: { id: true, status: true } } } }),
      db.sale.count({ where }),
    ]);
    return (
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
          <input type="hidden" name="view" value="sold" />
          <Input name="q" defaultValue={q} placeholder="Chassis, customer, mobile, reg. no. or invoice…" aria-label="Search sold vehicles" className="max-w-sm" />
          <Select name="model" defaultValue={sp.model ?? ""} aria-label="Model" className="w-44"><option value="">All models</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Input type="date" name="from" defaultValue={sp.from} aria-label="Sold from" className="w-40" />
          <Input type="date" name="to" defaultValue={sp.to} aria-label="Sold to" className="w-40" />
          <button className={buttonClass("secondary")}>Search</button>
        </form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Sold</Th><Th>Customer</Th><Th>Vehicle / chassis</Th><Th>Invoice</Th><Th>Finance</Th><Th>Insurance</Th><Th>RTO</Th><Th>Warranty</Th><Th>Subsidy</Th><Th align="right">Margin</Th></tr></thead>
            <tbody>{rows.map((s) => {
              const insExp = s.insuranceExpiry;
              const margin = D(s.saleValue).div(D(1).plus(D(s.unit.model.gstRate).div(100))).minus(s.unit.purchasePrice);
              return (
                <tr key={s.id}>
                  <Td className="text-ink-2">{formatDateIN(s.saleDate)}</Td>
                  <Td><Link href={`/admin/customers/${s.customer.id}`} className="font-medium hover:underline">{s.customer.name}</Link><span className="block text-xs text-ink-3 num">{s.customer.phone}</span></Td>
                  <Td>{s.unit.model.name}<span className="block font-mono text-xs text-ink-3">{s.unit.chassisNo}</span></Td>
                  <Td>{s.invoice ? <Link href={`/admin/billing/${s.invoice.id}`} className="font-mono text-xs hover:underline">{s.invoice.number}</Link> : "—"}</Td>
                  <Td>{s.emiPlan ? <Link href={`/admin/emi/${s.emiPlan.id}`} className="text-sm hover:underline">EMI · {s.emiPlan.status.toLowerCase()}</Link> : s.financeType === "BANK_FINANCE" ? (s.financerName ?? "Bank") : "Full"}</Td>
                  <Td>{insExp ? <span className={insExp < asOf ? "text-bad" : daysBetween(asOf, insExp) < 30 ? "text-warn" : ""}>{formatDateIN(insExp)}</span> : <Badge tone="warn">missing</Badge>}</Td>
                  <Td><Badge tone={s.rtoStatus === "REGISTERED" || s.rtoStatus === "NOT_REQUIRED" ? "good" : "warn"}>{s.registrationNo ?? s.rtoStatus.replace("_", " ").toLowerCase()}</Badge></Td>
                  <Td className="text-xs text-ink-2">{s.warrantyEnd ? `till ${formatDateIN(s.warrantyEnd)}` : "—"}</Td>
                  <Td>{s.subsidyStatus === "NOT_APPLICABLE" ? "—" : <Badge tone={s.subsidyStatus === "RECEIVED" ? "good" : s.subsidyStatus === "REJECTED" ? "bad" : "warn"}>{s.subsidyStatus.toLowerCase()}</Badge>}</Td>
                  <Td align="right" className="num">{can(user.role, "finance.view") ? formatINR(margin) : "—"}</Td>
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState icon={<Bike className="size-5" />} title="No sales match" />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => qs({ page: n })} />
      </Card>
    );
  }
}
