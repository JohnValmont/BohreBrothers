"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { Modal } from "@/components/admin/modal";
import { useToast } from "@/components/admin/toast";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL, transactionSchema, fieldErrors } from "@/lib/validation";
import { enqueue } from "@/lib/offline-queue";
import { removeTransaction, saveTransaction } from "./actions";

type Cat = { id: string; name: string; type: "INCOME" | "EXPENSE" };
export type TxnRow = { id: string; type: "INCOME" | "EXPENSE"; categoryId: string; amount: string; date: string; mode: string; party: string | null; reference: string | null; notes: string | null };

export function TxnDialog({ categories, initial, trigger, defaultOpen }: { categories: Cat[]; initial?: TxnRow; trigger?: "button" | "icon"; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [type, setType] = useState<"INCOME" | "EXPENSE">(initial?.type ?? "EXPENSE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  // Category names are not sensitive; the offline page (public/offline.html) reads them to offer quick entry.
  useEffect(() => { try { localStorage.setItem("bb.categories", JSON.stringify(categories)); } catch { /* storage full or blocked */ } }, [categories]);

  function submit(form: FormData) {
    const plain = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
    const parsed = transactionSchema.safeParse(plain);
    if (!parsed.success) { setErrors(fieldErrors(parsed.error)); return; }
    setErrors({});
    if (!navigator.onLine && !initial) {
      enqueue({ ...plain, clientRef: crypto.randomUUID() });
      toast("Offline — saved on this device. It will sync automatically.");
      setOpen(false);
      return;
    }
    start(async () => {
      const r = await saveTransaction(form);
      if (r.ok) { toast(initial ? "Entry updated" : "Entry added"); setOpen(false); router.refresh(); }
      else { setErrors(r.fields ?? {}); toast(r.error, "bad"); }
    });
  }

  return (
    <>
      {trigger === "icon" ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Edit entry"><Pencil className="size-4" /></button>
      ) : (
        <Button type="button" variant="accent" onClick={() => setOpen(true)}><Plus className="size-4" /> Add entry</Button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={initial ? "Edit entry" : "Add income or expense"}>
        <form action={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          {initial && <input type="hidden" name="id" value={initial.id} />}
          <fieldset className="sm:col-span-2">
            <legend className="sr-only">Type</legend>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-1">
              {(["EXPENSE", "INCOME"] as const).map((t) => (
                <label key={t} className={`cursor-pointer rounded-lg py-2 text-center text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${type === t ? (t === "INCOME" ? "bg-good text-white" : "bg-bad text-white") : "text-ink-2"}`}>
                  <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />{t === "INCOME" ? "Income" : "Expense"}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Amount (₹)" htmlFor="t-amount" error={errors.amount} required>
            <Input id="t-amount" name="amount" inputMode="decimal" defaultValue={initial?.amount} placeholder="0.00" invalid={!!errors.amount} className="num text-lg font-semibold" />
          </Field>
          <Field label="Date" htmlFor="t-date" error={errors.date} required>
            <Input id="t-date" name="date" type="date" defaultValue={initial?.date ?? today} max={today} />
          </Field>
          <Field label="Category" htmlFor="t-cat" error={errors.categoryId} required>
            <Select id="t-cat" name="categoryId" defaultValue={initial?.categoryId ?? ""} key={type} invalid={!!errors.categoryId}>
              <option value="" disabled>Choose…</option>
              {categories.filter((c) => c.type === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Payment mode" htmlFor="t-mode">
            <Select id="t-mode" name="mode" defaultValue={initial?.mode ?? "CASH"}>
              {PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI" && m !== "FINANCE").map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}
            </Select>
          </Field>
          <Field label={type === "INCOME" ? "Received from" : "Paid to"} htmlFor="t-party">
            <Input id="t-party" name="party" defaultValue={initial?.party ?? ""} maxLength={120} />
          </Field>
          <Field label="Reference / bill no." htmlFor="t-ref">
            <Input id="t-ref" name="reference" defaultValue={initial?.reference ?? ""} maxLength={120} />
          </Field>
          <Field label="Notes" htmlFor="t-notes" className="sm:col-span-2">
            <Textarea id="t-notes" name="notes" defaultValue={initial?.notes ?? ""} rows={2} maxLength={1000} />
          </Field>
          <Field label="Attachments (bill photo / PDF)" htmlFor="t-att" className="sm:col-span-2" hint="JPG, PNG, WebP or PDF up to 8 MB. Stored encrypted.">
            <Input id="t-att" name="attachments" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function DeleteTxn({ id }: { id: string }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <>
      <button type="button" onClick={() => setConfirm(true)} className="rounded-md p-1.5 text-ink-3 hover:bg-bad-soft hover:text-bad" aria-label="Delete entry"><Trash2 className="size-4" /></button>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this entry?">
        <p className="text-sm text-ink-2">The entry is removed from reports. A copy is kept in the audit log.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>Keep</Button>
          <Button variant="danger" disabled={pending} onClick={() => start(async () => { const r = await removeTransaction(id); toast(r.ok ? "Deleted" : r.error, r.ok ? "good" : "bad"); setConfirm(false); router.refresh(); })}>Delete</Button>
        </div>
      </Modal>
    </>
  );
}
