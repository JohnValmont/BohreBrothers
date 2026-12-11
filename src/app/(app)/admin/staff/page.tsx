import { Plus, UserCog } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { addDays, formatDateIN, formatDateTimeIN, todayIST } from "@/lib/core/dates";
import { D, formatINR, sum } from "@/lib/core/money";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { ActionButton, FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { markAttendance, payCommission, saveUser } from "./actions";

export const metadata = { title: "Staff & attendance" };
const ATT = { PRESENT: ["P", "good"], ABSENT: ["A", "bad"], HALF_DAY: ["½", "warn"], LEAVE: ["L", "info"] } as const;

export default async function StaffPage() {
  const me = await requireUser("attendance.self");
  const manage = can(me.role, "staff.manage");
  const asOf = todayIST();
  const days = Array.from({ length: 14 }, (_, i) => addDays(asOf, i - 13));
  const monthStart = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), 1));
  const [users, attendance, commissions, mine] = await Promise.all([
    db.user.findMany({ where: manage ? {} : { id: me.id }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.attendance.findMany({ where: { date: { gte: days[0] }, ...(manage ? {} : { userId: me.id }) } }),
    db.commission.findMany({ where: manage ? {} : { userId: me.id }, orderBy: { createdAt: "desc" }, take: 60, include: { user: { select: { name: true } }, sale: { select: { saleDate: true, customer: { select: { name: true } }, unit: { select: { model: { select: { name: true } } } } } } } }),
    db.attendance.findUnique({ where: { userId_date: { userId: me.id, date: asOf } } }),
  ]);
  const monthComm = (uid: string) => sum(commissions.filter((c) => c.userId === uid && c.sale.saleDate >= monthStart).map((c) => c.amount));
  const userFields = (u?: (typeof users)[number]): FieldSpec[] => [
    ...(u ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: u.id }] : []),
    { name: "name", label: "Name", required: true, defaultValue: u?.name }, { name: "email", label: "Login email", type: "email", required: true, defaultValue: u?.email },
    { name: "phone", label: "Mobile", type: "tel", defaultValue: u?.phone },
    { name: "role", label: "Role", type: "select", defaultValue: u?.role ?? "STAFF", options: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label })) },
    { name: "commissionPct", label: "Commission % of taxable vehicle value", defaultValue: u?.commissionPct.toString() ?? "0" },
    { name: "password", label: u ? "New password (leave blank to keep)" : "Initial password", type: "password", hint: "Min 10 characters with a letter and a digit. Changing it signs the user out everywhere." },
    { name: "active", label: "Active (can sign in)", type: "checkbox", defaultValue: u?.active ?? true, full: true },
  ];
  return (
    <>
      <PageHeader title="Staff & attendance" description="Users and roles, daily attendance, and sales commission."
        actions={<>
          <FormDialog title="Mark my attendance" trigger={mine ? `Today: ${mine.status.toLowerCase().replace("_", " ")}${mine.checkIn ? ` (in ${mine.checkIn}${mine.checkOut ? `, out ${mine.checkOut}` : ""})` : ""}` : "Check in"} triggerClassName={buttonClass(mine ? "secondary" : "accent")} action={markAttendance} submitLabel="Save"
            fields={[{ name: "status", label: "Status", type: "select", defaultValue: mine?.status ?? "PRESENT", options: [{ value: "PRESENT", label: "Present" }, { value: "HALF_DAY", label: "Half day" }, { value: "LEAVE", label: "Leave" }, { value: "ABSENT", label: "Absent" }] }, ...(mine?.checkIn && !mine.checkOut ? [{ name: "checkout", label: "Check out now", type: "checkbox" as const, defaultValue: true }] : [])]} />
          {manage && <FormDialog title="Add user" trigger="Add user" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} fields={userFields()} action={saveUser} />}
        </>} />
      {manage && (
        <Card className="mb-6">
          <CardHeader title="Team" description="Role permissions: Owner — everything. Manager — everything except backup, settings and deleting finance entries. Accountant — money, billing, EMI and reports. Staff — sales floor: leads, customers, drafts, service." />
          <Table>
            <thead><tr><Th>User</Th><Th>Role</Th><Th align="right">Commission</Th><Th align="right">Earned this month</Th><Th>Last sign-in</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.id}>
                <Td><span className="font-medium">{u.name}</span><span className="block text-xs text-ink-3">{u.email}</span></Td>
                <Td>{ROLE_LABEL[u.role]}</Td>
                <Td align="right">{u.commissionPct.toString()}%</Td>
                <Td align="right" className="num">{formatINR(monthComm(u.id))}</Td>
                <Td className="text-ink-2">{u.lastLoginAt ? formatDateTimeIN(u.lastLoginAt) : "Never"}</Td>
                <Td><Badge tone={u.active ? "good" : "neutral"}>{u.active ? "active" : "inactive"}</Badge></Td>
                <Td><FormDialog title={`Edit ${u.name}`} trigger="Edit" triggerVariant="ghost" fields={userFields(u)} action={saveUser} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      )}
      <Card className="mb-6">
        <CardHeader title="Attendance — last 14 days" description="P present · ½ half day · L leave · A absent" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-ink-3"><th className="px-5 py-2">Name</th>{days.map((d) => <th key={d.toISOString()} className="px-1 py-2 text-center font-normal">{d.getUTCDate()}<span className="block">{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][d.getUTCDay()]}</span></th>)}<th className="px-3 text-right">Present</th></tr></thead>
            <tbody>{users.filter((u) => u.active).map((u) => {
              const mineRows = attendance.filter((a) => a.userId === u.id);
              const present = mineRows.reduce((n, a) => n + (a.status === "PRESENT" ? 1 : a.status === "HALF_DAY" ? 0.5 : 0), 0);
              return (
                <tr key={u.id} className="border-t border-line">
                  <td className="px-5 py-2">{u.name}</td>
                  {days.map((d) => {
                    const a = mineRows.find((x) => x.date.getTime() === d.getTime());
                    const [t, tone] = a ? ATT[a.status] : ["·", "neutral"];
                    return <td key={d.toISOString()} className="px-1 text-center" title={a ? `${formatDateIN(d)}: ${a.status}${a.checkIn ? ` in ${a.checkIn}` : ""}${a.checkOut ? ` out ${a.checkOut}` : ""}` : formatDateIN(d)}><span className={`inline-grid size-6 place-items-center rounded text-xs ${tone === "good" ? "bg-good/15 text-good" : tone === "bad" ? "bg-bad/15 text-bad" : tone === "warn" ? "bg-warn/15 text-warn" : tone === "info" ? "bg-info/15 text-info" : "text-ink-3"}`}>{t}</span></td>;
                  })}
                  <td className="px-3 text-right num">{present}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHeader title="Commissions" description={manage ? "Paying a commission posts it as an expense." : "Your commission on sales you closed."} />
        {commissions.length ? (
          <Table>
            <thead><tr><Th>Sale</Th><Th>Salesperson</Th><Th align="right">Amount</Th><Th>Status</Th>{manage && <Th />}</tr></thead>
            <tbody>{commissions.map((c) => (
              <tr key={c.id}>
                <Td>{c.sale.unit.model.name} → {c.sale.customer.name}<span className="block text-xs text-ink-3">{formatDateIN(c.sale.saleDate)}</span></Td>
                <Td>{c.user.name}</Td>
                <Td align="right" className="num">{formatINR(c.amount)}</Td>
                <Td>{c.paid ? <Badge tone="good">paid {c.paidOn ? formatDateIN(c.paidOn) : ""}</Badge> : <Badge tone="warn">due</Badge>}</Td>
                {manage && <Td>{!c.paid && <ActionButton variant="ghost" confirmText={`Pay ${formatINR(c.amount)} to ${c.user.name}?`} action={payCommission.bind(null, c.id)}>Mark paid</ActionButton>}</Td>}
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState icon={<UserCog className="size-5" />} title="No commissions yet" />}
        {manage && <p className="border-t border-line px-5 py-3 text-sm text-ink-2">Unpaid total: <strong className="num">{formatINR(sum(commissions.filter((c) => !c.paid).map((c) => D(c.amount))))}</strong></p>}
      </Card>
    </>
  );
}
