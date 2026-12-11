import { notFound } from "next/navigation";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/ui";
import { BillEditor } from "@/components/admin/bill-editor";
import { editorContext, initialFromInvoice } from "../../editor-data";

export const metadata = { title: "Edit bill" };

export default async function EditBill({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("billing.create");
  const { id } = await params;
  const initial = await initialFromInvoice(id);
  if (!initial) notFound();
  if (initial.status === "ISSUED" && !can(user.role, "billing.issue")) notFound();
  const ctx = await editorContext();
  return (
    <>
      <PageHeader title={initial.status === "ISSUED" ? `Amend ${initial.number}` : "Edit draft"} />
      <BillEditor initial={initial} {...ctx} canIssue={can(user.role, "billing.issue")} />
    </>
  );
}
