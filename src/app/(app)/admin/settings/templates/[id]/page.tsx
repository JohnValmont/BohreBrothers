import { notFound } from "next/navigation";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { DEFAULT_TEMPLATE, parseTemplate } from "@/lib/invoice-template";
import { sampleDoc } from "@/lib/invoice-doc";
import { PageHeader } from "@/components/ui";
import { TemplateEditor } from "./template-editor";

export const metadata = { title: "Bill template" };

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("templates.manage");
  const { id } = await params;
  const t = id === "new" ? null : await db.invoiceTemplate.findUnique({ where: { id } });
  if (id !== "new" && !t) notFound();
  const a = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const doc = sampleDoc();
  doc.agency = { ...doc.agency, legalName: a.legalName, gstin: a.gstin, pan: a.pan, phone: a.phone, email: a.email, stateCode: a.stateCode, stateName: a.stateName, bankName: a.bankName, bankAccount: a.bankAccount, bankIfsc: a.bankIfsc, upiId: a.upiId, addressLines: [[a.addressLine1, a.addressLine2].filter(Boolean).join(", "), `${a.city} – ${a.pincode}, ${a.stateName}`] };
  return (
    <>
      <PageHeader title={t ? `Template: ${t.name}` : "New bill template"} description="Changes preview live on sample data. The PDF uses the same settings." />
      <TemplateEditor id={t?.id} name={t?.name ?? "New template"} isDefault={t?.isDefault ?? false} initial={t ? parseTemplate(t.config) : DEFAULT_TEMPLATE} doc={doc} />
    </>
  );
}
