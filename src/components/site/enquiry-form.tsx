"use client";

import { useActionState, useState } from "react";
import { submitEnquiry, type EnquiryState } from "@/app/(site)/actions";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import type { Dict } from "@/lib/i18n/dict";
import { isValidIndianMobile } from "@/lib/core/ids";

export function EnquiryForm({ t, locale, models, defaultModel }: { t: Dict["form"]; locale: string; models: { id: string; name: string }[]; defaultModel?: string }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, null);
  const [type, setType] = useState("TEST_DRIVE");
  const [phoneErr, setPhoneErr] = useState<string>();
  if (state?.ok) {
    return (
      <div role="status" className="rounded-2xl border border-good/30 bg-good-soft p-8 text-center">
        <p className="font-display text-xl font-semibold text-good">✓ {t.ok}</p>
      </div>
    );
  }
  const f = state?.fields ?? {};
  return (
    <form
      action={action}
      noValidate
      onSubmit={(e) => {
        const phone = (e.currentTarget.elements.namedItem("phone") as HTMLInputElement).value;
        if (!isValidIndianMobile(phone)) { e.preventDefault(); setPhoneErr("10-digit mobile number"); }
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <input type="hidden" name="locale" value={locale} />
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <Field label={t.name} htmlFor="enq-name" error={f.name} required>
        <Input id="enq-name" name="name" autoComplete="name" required minLength={2} maxLength={80} invalid={!!f.name} />
      </Field>
      <Field label={t.phone} htmlFor="enq-phone" error={phoneErr ?? f.phone} required>
        <Input id="enq-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="98XXXXXXXX" required invalid={!!(phoneErr ?? f.phone)} onChange={() => setPhoneErr(undefined)} />
      </Field>
      <Field label={t.type} htmlFor="enq-type">
        <Select id="enq-type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="TEST_DRIVE">{t.typeRide}</option>
          <option value="ENQUIRY">{t.typeEnquiry}</option>
          <option value="CALLBACK">{t.typeCallback}</option>
        </Select>
      </Field>
      <Field label={t.model} htmlFor="enq-model">
        <Select id="enq-model" name="modelId" defaultValue={defaultModel ?? ""}>
          <option value="">{t.any}</option>
          {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
      </Field>
      <Field label={t.city} htmlFor="enq-city">
        <Input id="enq-city" name="city" autoComplete="address-level2" maxLength={60} />
      </Field>
      {type === "TEST_DRIVE" ? (
        <Field label={t.date} htmlFor="enq-date" error={f.preferredDate}>
          <Input id="enq-date" name="preferredDate" type="date" min={new Date().toISOString().slice(0, 10)} />
        </Field>
      ) : <div className="hidden sm:block" />}
      <Field label={t.message} htmlFor="enq-msg" className="sm:col-span-2">
        <Textarea id="enq-msg" name="message" maxLength={600} rows={3} />
      </Field>
      {state?.error && <p className="text-sm text-bad sm:col-span-2" role="alert">{state.error}</p>}
      <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-3">{t.consent}</p>
        <Button type="submit" variant="accent" size="lg" disabled={pending}>{pending ? t.sending : t.submit}</Button>
      </div>
    </form>
  );
}
