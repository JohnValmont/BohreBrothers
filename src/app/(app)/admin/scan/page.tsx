import { requireUser } from "@/lib/server/auth";
import { visionConfigured } from "@/lib/server/vision";
import { FileText } from "lucide-react";
import { LinkButton, PageHeader } from "@/components/ui";
import { Scanner } from "./scanner";

export const metadata = { title: "Scan & OCR" };

export default async function ScanPage() {
  await requireUser("billing.create");
  return (
    <>
      <PageHeader title="Scan & OCR" description="Photograph an Aadhaar/PAN card, a chassis plate, a supplier invoice, an RC or an insurance policy. Every value is shown for you to check before anything is saved." actions={<LinkButton href="/admin/scan/bill" variant="accent"><FileText className="size-4" /> Scan a handwritten bill</LinkButton>} />
      <Scanner vision={visionConfigured() || !!process.env.API_ORIGIN} />
    </>
  );
}
