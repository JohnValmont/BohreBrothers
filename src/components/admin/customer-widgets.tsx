"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { addCustomerNote, revealKyc, uploadCustomerDoc } from "@/app/(app)/admin/customers/actions";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { useToast } from "./toast";

export function RevealKyc({ id }: { id: string }) {
  const [data, setData] = useState<{ aadhaar: string | null; pan: string | null } | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (data) return <div className="mt-2 rounded-lg bg-warn-soft p-3 font-mono text-sm text-warn"><p>Aadhaar: {data.aadhaar ?? "—"}</p><p>PAN: {data.pan ?? "—"}</p><p className="mt-1 font-sans text-[11px]">This view was logged.</p></div>;
  return <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => { const r = await revealKyc(id); if (r.ok && r.data) setData(r.data); else toast(r.ok ? "" : r.error, "bad"); })}><Eye className="size-3.5" /> Show full numbers</Button>;
}

export function DocUpload({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <form className="flex flex-wrap items-end gap-2" action={(f) => start(async () => { const r = await uploadCustomerDoc(f); toast(r.ok ? "Uploaded" : r.error, r.ok ? "good" : "bad"); if (r.ok) router.refresh(); })}>
      <input type="hidden" name="customerId" value={customerId} />
      <label className="sr-only" htmlFor="doc-cat">Document type</label>
      <Select id="doc-cat" name="category" className="w-40">
        {["PHOTO", "AADHAAR", "PAN", "ADDRESS_PROOF", "RC", "INSURANCE", "BANK", "OTHER"].map((c) => <option key={c} value={c}>{c.replace("_", " ").toLowerCase().replace(/^\w/, (x) => x.toUpperCase())}</option>)}
      </Select>
      <label className="sr-only" htmlFor="doc-file">File</label>
      <Input id="doc-file" name="file" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" className="max-w-60" />
      <Button type="submit" size="md" variant="secondary" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
    </form>
  );
}

export function NoteForm({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const [key, setKey] = useState(0);
  const toast = useToast();
  const router = useRouter();
  return (
    <form key={key} className="space-y-2" action={(f) => start(async () => { const r = await addCustomerNote(f); if (r.ok) { setKey((k) => k + 1); router.refresh(); } else toast(r.error, "bad"); })}>
      <input type="hidden" name="customerId" value={customerId} />
      <label className="sr-only" htmlFor="note-body">Note</label>
      <Textarea id="note-body" name="body" rows={2} placeholder="Add a note (call outcome, promise to pay, preference…)" required maxLength={2000} />
      <div className="flex justify-end"><Button size="sm" disabled={pending}>Add note</Button></div>
    </form>
  );
}
