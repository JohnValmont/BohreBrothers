import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { visionConfigured } from "@/lib/server/vision";
import { PageHeader } from "@/components/ui";
import { PaperBillScanner } from "./paper-bill-scanner";

export const metadata = { title: "Scan a paper bill" };

export default async function ScanPaperBillPage() {
  const user = await requireUser("billing.create");
  const models = await db.vehicleModel.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  return (
    <>
      <PageHeader title="Scan a paper bill" description="Photograph a handwritten bill. AI reads the Hindi and English handwriting, the app checks the numbers, you compare every field with the paper, then it is saved as a bill with its payments and the photo." />
      <PaperBillScanner vision={visionConfigured()} models={models} canIssue={can(user.role, "billing.issue")} canAddStock={can(user.role, "inventory.edit")} />
    </>
  );
}
