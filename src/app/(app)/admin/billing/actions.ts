"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { amendIssued, BusinessError, cancelInvoice, createDraft, issueInvoice, recordInvoicePayment, updateDraft } from "@/lib/server/services/billing";
import { paymentSchema, type InvoiceInput } from "@/lib/validation";
import { sendEmail, emailConfigured } from "@/lib/server/notify";
import { loadInvoiceDoc } from "@/lib/server/queries/invoice";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";

type Mode = "draft" | "issue" | "amend";

/** One entry point for the bill editor: save a draft, save-and-issue, or amend an issued bill with a reason. */
export async function saveInvoice(args: { id?: string; mode: Mode; input: InvoiceInput; reason?: string }): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const perm = args.mode === "amend" ? "billing.issue" : args.mode === "issue" ? "billing.issue" : "billing.create";
    const user = await assertPermission(perm);
    const actor = { id: user.id, name: user.name };
    let id = args.id;
    if (args.mode === "amend") {
      if (!id) throw new BusinessError("Nothing to amend.");
      await amendIssued(id, args.input, args.reason ?? "", actor);
    } else {
      id = id ? (await updateDraft(id, args.input, actor)).id : (await createDraft(args.input, actor)).id;
      if (args.mode === "issue") await issueInvoice(id, actor);
    }
    revalidatePath("/admin/billing");
    revalidatePath("/admin");
    return { id };
  }, args.mode === "issue" ? "Invoice issued" : args.mode === "amend" ? "Invoice amended — new version saved" : "Draft saved");
}

export async function issueDraft(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("billing.issue");
    await issueInvoice(id, { id: user.id, name: user.name });
    revalidatePath(`/admin/billing/${id}`);
    revalidatePath("/admin/billing");
  }, "Invoice issued");
}

export async function cancelBill(id: string, reason: string): Promise<ActionResult<{ deleted: boolean }>> {
  return run(async () => {
    const user = await assertPermission("billing.cancel");
    const out = await cancelInvoice(id, reason, { id: user.id, name: user.name });
    revalidatePath("/admin/billing");
    return { deleted: out === null };
  }, "Done");
}

export async function recordPayment(invoiceId: string, raw: Record<string, string>): Promise<ActionResult<{ paymentId: string }>> {
  return run(async () => {
    const user = await assertPermission("payments.record");
    const p = paymentSchema.parse(raw);
    if (p.mode === "IN_HOUSE_EMI") throw new BusinessError("Pick how the money was received (cash, UPI…).");
    const pay = await recordInvoicePayment(invoiceId, p, { id: user.id, name: user.name });
    revalidatePath(`/admin/billing/${invoiceId}`);
    return { paymentId: pay.id };
  }, "Payment recorded");
}

/** Emails the invoice PDF when SMTP is configured; otherwise tells the user what to set up. */
export async function emailInvoice(id: string, to: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("billing.view");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new BusinessError("Enter a valid email address.");
    if (!emailConfigured()) throw new BusinessError("Email is not set up yet. Add SMTP settings in the server environment (see DEPLOYMENT.md).");
    const loaded = await loadInvoiceDoc(id);
    if (!loaded) throw new BusinessError("Invoice not found.");
    // The PDF renderer is heavy; load it only when an invoice is actually emailed.
    const { renderInvoicePdf } = await import("@/lib/server/pdf/invoice-pdf");
    const pdf = await renderInvoicePdf(loaded.doc, loaded.template);
    const agency = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
    const r = await sendEmail(to, `Invoice ${loaded.doc.number} from ${agency.name}`,
      `Dear ${loaded.doc.billTo.name},\n\nPlease find your invoice ${loaded.doc.number} attached.\n\nRegards,\n${agency.name}\n${agency.phone}`,
      [{ filename: `${loaded.doc.number.replace(/\//g, "-")}.pdf`, content: pdf }]);
    if (!r.ok) throw new BusinessError(`Email failed: ${r.error}`);
    await audit({ actorId: user.id, action: "email", entity: "Invoice", entityId: id, summary: `Emailed ${loaded.doc.number} to ${to}` });
  }, "Invoice emailed");
}
