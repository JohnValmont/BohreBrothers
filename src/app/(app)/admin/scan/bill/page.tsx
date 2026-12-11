import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { visionConfigured } from "@/lib/server/vision";
import { PageHeader } from "@/components/ui";
import { PaperBillScanner } from "./paper-bill-scanner";

export const metadata = { title: "Scan a paper bill" };

export default async function ScanPaperBillPage() {
  const user = await requireUser("billing.create");
  // With a split deployment (API_ORIGIN set), the AI call runs on the API server, which holds ANTHROPIC_API_KEY;
  // this server cannot see that key, so show the button and let the API answer "not set up" if it is missing.
  const aiAvailable = visionConfigured() || !!process.env.API_ORIGIN;
  const models = await db.vehicleModel.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  return (
    <>
      <PageHeader title="Scan a paper bill" description="Photograph a handwritten bill. AI reads the Hindi and English handwriting, the app checks the numbers, you compare every field with the paper, then it is saved as a bill with its payments and the photo." />
      <PaperBillScanner vision={aiAvailable} models={models} canIssue={can(user.role, "billing.issue")} canAddStock={can(user.role, "inventory.edit")} />
    </>
  );
}
