import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/ui";
import { BillEditor } from "@/components/admin/bill-editor";
import { blankInitial, editorContext } from "../editor-data";

export const metadata = { title: "New bill" };

export default async function NewBill({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const user = await requireUser("billing.create");
  const { customer } = await searchParams;
  const ctx = await editorContext();
  const initial = await blankInitial(customer, ctx.agencyStateCode);
  return (
    <>
      <PageHeader title="New bill" description="Pick the customer and the exact vehicle from stock. Totals and GST update as you type." />
      <BillEditor initial={initial} {...ctx} canIssue={can(user.role, "billing.issue")} />
    </>
  );
}
