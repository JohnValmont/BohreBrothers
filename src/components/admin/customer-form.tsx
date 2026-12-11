"use client";

import { useActionState, useEffect, useState } from "react";
import { saveCustomer } from "@/app/(app)/admin/customers/actions";
import { Button, Card, CardHeader, Field, Input, Select, Textarea, Alert } from "@/components/ui";
import { INDIAN_STATES } from "@/lib/core/gst";
import { customerSchema, fieldErrors } from "@/lib/validation";
import type { ActionResult } from "@/lib/server/action";

export type CustomerFormValues = Partial<Record<string, string>> & { id?: string; aadhaarLast4?: string; panLast4?: string };

export function CustomerForm({ initial, next, prefill }: { initial?: CustomerFormValues; next?: string; prefill?: Record<string, string> }) {
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | null, FormData>(saveCustomer, null);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  // Scan & OCR hands KYC values over through sessionStorage (never the URL, which would end up in logs and history).
  const [scanned, setScanned] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (initial) return;
    const raw = sessionStorage.getItem("bb-scan-prefill");
    // sessionStorage only exists in the browser, so the scan prefill can only be read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (raw) { sessionStorage.removeItem("bb-scan-prefill"); try { setScanned(JSON.parse(raw)); } catch { /* ignore */ } }
  }, [initial]);
  const v = { ...initial, ...prefill, ...(scanned ?? {}) };
  const errors = { ...(state && !state.ok ? state.fields ?? {} : {}), ...clientErrors };
  const f = (name: string, label: string, props: React.ComponentProps<"input"> = {}, required = false) => (
    <Field label={label} htmlFor={`c-${name}`} error={errors[name]} required={required}>
      <Input id={`c-${name}`} name={name} defaultValue={v[name] ?? ""} invalid={!!errors[name]} {...props} />
    </Field>
  );
  return (
    <form key={scanned ? "scanned" : "plain"} action={action} noValidate className="space-y-4"
      onSubmit={(e) => {
        const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        const r = customerSchema.safeParse(data);
        if (!r.success) { e.preventDefault(); setClientErrors(fieldErrors(r.error)); } else setClientErrors({});
      }}>
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {next && <input type="hidden" name="next" value={next} />}
      {state && !state.ok && <Alert tone="bad" title={state.error} />}
      <Card>
        <CardHeader title="Contact" />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {f("name", "Full name", { autoComplete: "off", maxLength: 100 }, true)}
          {f("phone", "Mobile", { inputMode: "numeric", placeholder: "98XXXXXXXX" }, true)}
          {f("altPhone", "Alternate mobile", { inputMode: "numeric" })}
          {f("email", "Email", { type: "email" })}
          {f("dob", "Date of birth", { type: "date" })}
          {f("gstin", "GSTIN (business buyers)", { maxLength: 15, className: "uppercase" })}
          <Field label="Address" htmlFor="c-addressLine" className="sm:col-span-2 lg:col-span-3"><Input id="c-addressLine" name="addressLine" defaultValue={v.addressLine ?? ""} maxLength={300} /></Field>
          {f("city", "City / town")}
          <Field label="State (decides CGST+SGST or IGST)" htmlFor="c-stateCode" error={errors.stateCode}>
            <Select id="c-stateCode" name="stateCode" defaultValue={v.stateCode ?? "23"}>
              {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </Select>
          </Field>
          {f("pincode", "PIN code", { inputMode: "numeric", maxLength: 6 })}
        </div>
      </Card>
      <Card>
        <CardHeader title="KYC" description="Aadhaar and PAN are encrypted at rest and shown masked. Leave blank to keep the saved value." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label={`Aadhaar number${initial?.aadhaarLast4 ? ` (saved: XXXX XXXX ${initial.aadhaarLast4})` : ""}`} htmlFor="c-aadhaar" error={errors.aadhaar} hint="12 digits — checked with the Aadhaar checksum">
            <Input id="c-aadhaar" name="aadhaar" defaultValue={scanned?.aadhaar ?? prefill?.aadhaar ?? ""} inputMode="numeric" autoComplete="off" maxLength={14} invalid={!!errors.aadhaar} />
          </Field>
          <Field label={`PAN${initial?.panLast4 ? ` (saved: XXXXXX${initial.panLast4})` : ""}`} htmlFor="c-pan" error={errors.pan}>
            <Input id="c-pan" name="pan" defaultValue={scanned?.pan ?? prefill?.pan ?? ""} autoComplete="off" maxLength={10} className="uppercase" invalid={!!errors.pan} />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Nominee & references" />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          {f("nomineeName", "Nominee name")}{f("nomineeRelation", "Relation")}{f("nomineePhone", "Nominee mobile", { inputMode: "numeric" })}
          {f("ref1Name", "Reference 1 name")}{f("ref1Phone", "Reference 1 mobile", { inputMode: "numeric" })}{f("ref1Relation", "Relation")}
          {f("ref2Name", "Reference 2 name")}{f("ref2Phone", "Reference 2 mobile", { inputMode: "numeric" })}{f("ref2Relation", "Relation")}
          <Field label="Notes" htmlFor="c-notes" className="sm:col-span-3"><Textarea id="c-notes" name="notes" defaultValue={v.notes ?? ""} maxLength={2000} /></Field>
        </div>
      </Card>
      <div className="flex justify-end"><Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : initial?.id ? "Save changes" : "Add customer"}</Button></div>
    </form>
  );
}
