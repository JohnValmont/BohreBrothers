"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { can } from "@/lib/rbac";
import { storeUpload } from "@/lib/server/storage";
import { BusinessError } from "@/lib/server/services/billing";
import { importPaperBill, type PaperImportResult } from "@/lib/server/services/paper-bill";
import type { PaperBill } from "@/lib/core/paper-bill";

/** Saves a reviewed paper bill. FormData: bill (JSON), photo (file, optional), modelId, purchasePrice, issue ("1"). */
export async function savePaperBill(form: FormData): Promise<ActionResult<PaperImportResult>> {
  return run(async () => {
    const issue = form.get("issue") === "1";
    const user = await assertPermission(issue ? "billing.issue" : "billing.create");
    let bill: PaperBill;
    try { bill = JSON.parse(String(form.get("bill") ?? "")); } catch { throw new BusinessError("The bill data could not be read. Scan again."); }
    const photo = form.get("photo");
    const out = await importPaperBill(
      { bill, modelId: String(form.get("modelId") ?? "") || undefined, purchasePrice: String(form.get("purchasePrice") ?? "") || undefined, issue, canAddStock: can(user.role, "inventory.edit") },
      { id: user.id, name: user.name },
      photo instanceof File && photo.size ? { store: () => storeUpload(photo) } : undefined,
    );
    revalidatePath("/admin/billing");
    revalidatePath("/admin/inventory");
    revalidatePath("/admin");
    return out;
  }, form.get("issue") === "1" ? "Bill saved and issued" : "Bill saved as draft");
}
