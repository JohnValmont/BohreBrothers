"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run } from "@/lib/server/action";
import { db } from "@/lib/server/db";
import { storeUpload } from "@/lib/server/storage";
import { transactionSchema } from "@/lib/validation";
import { createTransaction, deleteTransaction, updateTransaction } from "@/lib/server/services/finance";

export async function saveTransaction(form: FormData) {
  return run(async () => {
    const user = await assertPermission("finance.edit");
    const id = String(form.get("id") ?? "");
    const input = transactionSchema.parse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
    const t = id ? await updateTransaction(id, input, user) : await createTransaction(input, user);
    for (const f of form.getAll("attachments")) {
      if (f instanceof File && f.size > 0) {
        const s = await storeUpload(f);
        await db.document.create({ data: { ...s, transactionId: t.id, category: "EXPENSE_RECEIPT", title: f.name.slice(0, 120), uploadedBy: user.name } });
      }
    }
    revalidatePath("/admin/finance");
    return { id: t.id };
  }, "Saved");
}

export async function removeTransaction(id: string) {
  return run(async () => {
    const user = await assertPermission("finance.delete");
    await deleteTransaction(id, user);
    revalidatePath("/admin/finance");
  }, "Deleted");
}
