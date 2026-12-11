"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { blindIndex, decryptString, encryptString } from "@/lib/server/crypto";
import { storeUpload } from "@/lib/server/storage";
import { customerSchema } from "@/lib/validation";
import { dateOnly } from "@/lib/core/dates";
import { INDIAN_STATES } from "@/lib/core/gst";
import type { DocCategory } from "@prisma/client";

const strings = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string"));

export async function saveCustomer(_prev: ActionResult<{ id: string }> | null, form: FormData): Promise<ActionResult<{ id: string }>> {
  const res = await run(async () => {
    const user = await assertPermission("customers.edit");
    const id = String(form.get("id") ?? "") || null;
    const d = customerSchema.parse(strings(form));
    const state = INDIAN_STATES.find((s) => s.code === d.stateCode);
    const refs = [[d.ref1Name, d.ref1Phone, d.ref1Relation], [d.ref2Name, d.ref2Phone, d.ref2Relation]].filter(([n]) => n).map(([name, phone, relation]) => ({ name, phone, relation }));
    const data = {
      name: d.name, phone: d.phone, altPhone: d.altPhone ?? null, email: d.email ?? null, addressLine: d.addressLine ?? null, city: d.city ?? null,
      state: state?.name ?? d.state ?? null, stateCode: d.stateCode ?? null, pincode: d.pincode ?? null, dob: d.dob ? dateOnly(d.dob) : null, gstin: d.gstin ?? null,
      nomineeName: d.nomineeName ?? null, nomineeRelation: d.nomineeRelation ?? null, nomineePhone: d.nomineePhone ?? null, references: refs, notes: d.notes ?? null,
      // KYC: only overwrite when a new value was typed; blank keeps the existing encrypted value
      ...(d.aadhaar ? { aadhaarEnc: encryptString(d.aadhaar), aadhaarLast4: d.aadhaar.slice(-4), aadhaarHash: blindIndex(d.aadhaar) } : {}),
      ...(d.pan ? { panEnc: encryptString(d.pan), panLast4: d.pan.slice(-4), panHash: blindIndex(d.pan) } : {}),
    };
    if (id) {
      const before = await db.customer.findUniqueOrThrow({ where: { id } });
      const c = await db.customer.update({ where: { id }, data });
      await audit({ actorId: user.id, action: "update", entity: "Customer", entityId: id, summary: `Updated ${c.name}`, before, after: c });
      return { id };
    }
    const c = await db.customer.create({ data });
    await audit({ actorId: user.id, action: "create", entity: "Customer", entityId: c.id, summary: `Added customer ${c.name}` });
    return { id: c.id };
  });
  if (res.ok && res.data) {
    revalidatePath("/admin/customers");
    const next = String(form.get("next") ?? "");
    redirect(next.startsWith("/admin/") ? `${next}${next.includes("?") ? "&" : "?"}customer=${res.data.id}` : `/admin/customers/${res.data.id}`);
  }
  return res;
}

/** Shows full Aadhaar/PAN to roles allowed to see it; every reveal is written to the audit log. */
export async function revealKyc(customerId: string) {
  return run(async () => {
    const user = await assertPermission("kyc.reveal");
    const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
    await audit({ actorId: user.id, action: "reveal", entity: "Customer", entityId: customerId, summary: `Viewed full KYC numbers of ${c.name}` });
    return { aadhaar: c.aadhaarEnc ? decryptString(c.aadhaarEnc).replace(/(\d{4})(?=\d)/g, "$1 ") : null, pan: c.panEnc ? decryptString(c.panEnc) : null };
  });
}

export async function uploadCustomerDoc(form: FormData) {
  return run(async () => {
    const user = await assertPermission("customers.edit");
    const customerId = String(form.get("customerId"));
    const category = String(form.get("category") ?? "OTHER") as DocCategory;
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("Choose a file");
    const s = await storeUpload(file);
    const doc = await db.document.create({ data: { ...s, customerId, category, title: String(form.get("title") || file.name).slice(0, 120), uploadedBy: user.name } });
    if (category === "PHOTO") await db.customer.update({ where: { id: customerId }, data: { photoDocId: doc.id } });
    await audit({ actorId: user.id, action: "upload", entity: "Document", entityId: doc.id, summary: `${category} uploaded for customer` });
    revalidatePath(`/admin/customers/${customerId}`);
  }, "Uploaded");
}

export async function addCustomerNote(form: FormData) {
  return run(async () => {
    const user = await assertPermission("customers.edit");
    const customerId = String(form.get("customerId"));
    const body = String(form.get("body") ?? "").trim().slice(0, 2000);
    if (!body) throw new Error("Write a note");
    await db.customerNote.create({ data: { customerId, body, authorName: user.name } });
    revalidatePath(`/admin/customers/${customerId}`);
  }, "Note added");
}
