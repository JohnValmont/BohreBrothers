import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { INDIAN_STATES } from "@/lib/core/gst";
import { formatDateTimeIN } from "@/lib/core/dates";
import { Badge, Card, CardHeader, LinkButton, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/admin/form-dialog";
import { deleteTemplate, duplicateTemplate, saveAgency } from "./actions";

export const metadata = { title: "Settings & bill templates" };

export default async function SettingsPage() {
  const user = await requireUser("templates.manage");
  const [a, templates] = await Promise.all([
    db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } }),
    db.invoiceTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }], include: { _count: { select: { invoices: true } } } }),
  ]);
  const rows: [string, string | null][] = [
    ["Trade name", a.name], ["Legal name", a.legalName], ["GSTIN", a.gstin], ["PAN", a.pan], ["State", `${a.stateCode} · ${a.stateName}`],
    ["Address", [a.addressLine1, a.addressLine2, `${a.city} ${a.pincode}`].filter(Boolean).join(", ")], ["Phone / WhatsApp", `${a.phone}${a.whatsapp ? ` / ${a.whatsapp}` : ""}`],
    ["Email", a.email], ["Bank", a.bankName ? `${a.bankName} · ${a.bankAccount} · ${a.bankIfsc}` : null], ["UPI", a.upiId], ["Invoice prefix", `${a.invoicePrefix}/FY/00001`],
    ["Reminders", `${a.reminderDaysBefore} days before due · customer messages ${a.remindCustomers ? "on" : "off"}`],
  ];
  return (
    <>
      <PageHeader title="Settings" description="Business details printed on every bill, and the bill templates." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Business profile" description="Placeholder values were used for the demo — replace them with your real GSTIN, address and bank details before issuing real bills."
            action={can(user.role, "settings.manage") ? <FormDialog title="Edit business profile" trigger="Edit" triggerVariant="secondary" action={saveAgency} fields={[
              { name: "name", label: "Trade name", defaultValue: a.name }, { name: "legalName", label: "Legal name (as on GST certificate)", defaultValue: a.legalName },
              { name: "gstin", label: "GSTIN", defaultValue: a.gstin }, { name: "pan", label: "PAN", defaultValue: a.pan },
              { name: "stateCode", label: "State", type: "select", defaultValue: a.stateCode, options: INDIAN_STATES.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` })) },
              { name: "pincode", label: "PIN code", defaultValue: a.pincode }, { name: "addressLine1", label: "Address line 1", defaultValue: a.addressLine1, full: true },
              { name: "addressLine2", label: "Address line 2", defaultValue: a.addressLine2, full: true }, { name: "city", label: "City", defaultValue: a.city },
              { name: "phone", label: "Phone", defaultValue: a.phone }, { name: "whatsapp", label: "WhatsApp", defaultValue: a.whatsapp }, { name: "email", label: "Email", defaultValue: a.email },
              { name: "website", label: "Website", defaultValue: a.website }, { name: "bankName", label: "Bank name", defaultValue: a.bankName }, { name: "bankAccount", label: "Account no.", defaultValue: a.bankAccount },
              { name: "bankIfsc", label: "IFSC", defaultValue: a.bankIfsc }, { name: "upiId", label: "UPI ID", defaultValue: a.upiId },
              { name: "mapEmbedUrl", label: "Google Maps embed URL", defaultValue: a.mapEmbedUrl, full: true },
              { name: "invoicePrefix", label: "Invoice prefix", defaultValue: a.invoicePrefix, hint: "Changing it affects new numbers only" },
              { name: "reminderDaysBefore", label: "EMI reminder days before due", defaultValue: String(a.reminderDaysBefore) },
              { name: "remindCustomers", label: "Also message customers (email/WhatsApp when configured)", type: "checkbox", defaultValue: a.remindCustomers, full: true },
            ]} /> : undefined} />
          <dl className="divide-y divide-line text-sm">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[150px_1fr] gap-3 px-5 py-2.5"><dt className="text-ink-3">{k}</dt><dd>{v ?? "—"}</dd></div>)}</dl>
        </Card>
        <Card>
          <CardHeader title="Bill templates" description="Each invoice remembers its template, so old bills reprint exactly as issued." action={<LinkButton href="/admin/settings/templates/new" size="sm" variant="accent">New template</LinkButton>} />
          <Table>
            <thead><tr><Th>Template</Th><Th align="right">Used by</Th><Th>Updated</Th><Th /></tr></thead>
            <tbody>{templates.map((t) => (
              <tr key={t.id}>
                <Td><Link href={`/admin/settings/templates/${t.id}`} className="font-medium hover:underline">{t.name}</Link>{t.isDefault && <Badge tone="good" className="ml-2">default</Badge>}</Td>
                <Td align="right">{t._count.invoices}</Td>
                <Td className="text-ink-2">{formatDateTimeIN(t.updatedAt)}</Td>
                <Td><div className="flex gap-1"><Link href={`/admin/settings/templates/${t.id}`} className={buttonClass("ghost", "sm")}>Edit</Link><ActionButton variant="ghost" action={duplicateTemplate.bind(null, t.id)}>Duplicate</ActionButton>{!t.isDefault && <ActionButton variant="ghost" confirmText={`Delete “${t.name}”?`} action={deleteTemplate.bind(null, t.id)}>Delete</ActionButton>}</div></Td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
