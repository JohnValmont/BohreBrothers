import { requireUser } from "@/lib/server/auth";
import { PageHeader } from "@/components/ui";
import { CustomerForm } from "@/components/admin/customer-form";

export const metadata = { title: "Add customer" };

export default async function NewCustomer({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("customers.edit");
  const sp = await searchParams;
  const { next, ...prefill } = sp; // prefill comes from the OCR scan screen
  return (
    <>
      <PageHeader title="Add customer" description="Tip: use Scan & OCR to read an Aadhaar or PAN card and fill this form automatically." />
      <CustomerForm next={next} prefill={prefill} />
    </>
  );
}
