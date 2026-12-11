"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Mail, MessageCircle, Pencil, Printer, Ban, BadgeCheck, IndianRupee, CalendarClock } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, LinkButton, Select, buttonClass } from "@/components/ui";
import { Modal } from "@/components/admin/modal";
import { useToast } from "@/components/admin/toast";
import { formatINR } from "@/lib/core/money";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL } from "@/lib/validation";
import { cancelBill, emailInvoice, issueDraft, recordPayment } from "../actions";

export function InvoiceActions({ id, status, number, phone, email, shareText, balance, emiPlanId, perms }: {
  id: string; status: "DRAFT" | "ISSUED" | "CANCELLED"; number: string; phone: string; email: string | null; shareText: string; balance: string; emiPlanId: string | null;
  perms: { issue: boolean; edit: boolean; cancel: boolean; pay: boolean };
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [dlg, setDlg] = useState<null | "pay" | "cancel" | "email">(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const pdf = `/api/invoices/${id}/pdf`;

  const act = (fn: () => Promise<{ ok: boolean; error?: string; message?: string; fields?: Record<string, string> }>, after?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) { toast(r.message ?? "Done"); setDlg(null); setErrors({}); after?.(); router.refresh(); }
    else { setErrors(r.fields ?? {}); toast(r.error ?? "Failed", "bad"); }
  });

  return (
    <Card>
      <CardHeader title="Actions" />
      <div className="grid grid-cols-2 gap-2 p-5">
        <a href={`${pdf}?download=1`} className={buttonClass("secondary", "sm")}><Download className="size-4" /> PDF</a>
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => { const w = window.open(pdf, "_blank"); w?.addEventListener("load", () => w.print()); }}><Printer className="size-4" /> Print</button>
        <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><MessageCircle className="size-4" /> WhatsApp</a>
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setDlg("email")}><Mail className="size-4" /> Email</button>
        {status === "DRAFT" && perms.issue && <Button size="sm" variant="accent" className="col-span-2" disabled={pending} onClick={() => confirm("Issue this invoice? A permanent number will be assigned.") && act(() => issueDraft(id))}><BadgeCheck className="size-4" /> Issue invoice</Button>}
        {status !== "CANCELLED" && perms.edit && <LinkButton href={`/admin/billing/${id}/edit`} size="sm" variant="secondary"><Pencil className="size-4" /> {status === "DRAFT" ? "Edit draft" : "Amend"}</LinkButton>}
        {status === "ISSUED" && Number(balance) > 0 && perms.pay && <Button size="sm" variant="primary" onClick={() => setDlg("pay")}><IndianRupee className="size-4" /> Receive {formatINR(balance)}</Button>}
        {emiPlanId && <LinkButton href={`/admin/emi/${emiPlanId}`} size="sm" variant="primary"><CalendarClock className="size-4" /> EMI plan</LinkButton>}
        {status !== "CANCELLED" && perms.cancel && <Button size="sm" variant="ghost" className="text-bad" onClick={() => setDlg("cancel")}><Ban className="size-4" /> {status === "DRAFT" ? "Discard draft" : "Cancel invoice"}</Button>}
      </div>
      <p className="px-5 pb-5 text-xs text-ink-3">WhatsApp opens a chat with the message; attach the downloaded PDF there. Sending documents automatically needs the WhatsApp Business API (see DEPLOYMENT.md).</p>

      <Modal open={dlg === "pay"} onClose={() => setDlg(null)} title={`Receive payment on ${number}`}>
        <form className="grid gap-4 sm:grid-cols-2" action={(f) => act(() => recordPayment(id, Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]))))}>
          <Field label="Amount ₹" htmlFor="amt" error={errors.amount} hint={`Balance ${formatINR(balance)}`}><Input id="amt" name="amount" defaultValue={Number(balance).toFixed(0)} inputMode="decimal" /></Field>
          <Field label="Date" htmlFor="pd" error={errors.paidOn}><Input id="pd" name="paidOn" type="date" defaultValue={today} max={today} /></Field>
          <Field label="Mode" htmlFor="pm"><Select id="pm" name="mode" defaultValue="UPI">{PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI").map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}</Select></Field>
          <Field label="Reference (UTR / cheque)" htmlFor="ref"><Input id="ref" name="reference" /></Field>
          <Field label="Notes" htmlFor="pn" className="sm:col-span-2"><Input id="pn" name="notes" /></Field>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>Close</Button><Button disabled={pending} variant="accent">{pending ? "Saving…" : "Save & make receipt"}</Button></div>
        </form>
      </Modal>

      <Modal open={dlg === "cancel"} onClose={() => setDlg(null)} title={status === "DRAFT" ? "Discard this draft?" : `Cancel ${number}?`}>
        <form className="space-y-4" action={(f) => act(() => cancelBill(id, String(f.get("reason") ?? "")), status === "DRAFT" ? () => router.push("/admin/billing") : undefined)}>
          <p className="text-sm text-ink-2">{status === "DRAFT" ? "The draft will be deleted." : "The number stays used (never re-issued), the vehicle goes back to stock and the sale is removed from the books. This is recorded in the audit log."}</p>
          <Field label="Reason" htmlFor="cr"><Input id="cr" name="reason" required minLength={5} defaultValue={status === "DRAFT" ? "Draft not needed" : ""} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>Keep</Button><Button disabled={pending} className="bg-bad text-white">{status === "DRAFT" ? "Discard" : "Cancel invoice"}</Button></div>
        </form>
      </Modal>

      <Modal open={dlg === "email"} onClose={() => setDlg(null)} title="Email invoice PDF">
        <form className="space-y-4" action={(f) => act(() => emailInvoice(id, String(f.get("to") ?? "")))}>
          <Field label="To" htmlFor="to"><Input id="to" name="to" type="email" defaultValue={email ?? ""} required /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>Close</Button><Button disabled={pending} variant="accent">Send</Button></div>
        </form>
      </Modal>
    </Card>
  );
}
