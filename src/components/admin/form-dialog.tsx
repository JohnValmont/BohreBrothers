"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea, buttonClass } from "@/components/ui";
import { Modal } from "@/components/admin/modal";
import { useToast } from "@/components/admin/toast";
import { cn } from "@/lib/utils";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "date" | "number" | "email" | "tel" | "select" | "textarea" | "checkbox" | "password" | "hidden";
  options?: { value: string; label: string }[];
  defaultValue?: string | boolean | null;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  full?: boolean; // span both columns
  inputMode?: "decimal" | "numeric" | "text" | "tel";
};

type Result = { ok: true; message?: string; data?: unknown } | { ok: false; error: string; fields?: Record<string, string> };

/**
 * A small declarative form-in-a-dialog used across admin modules. Validation runs on the server (zod) and
 * field errors come back keyed by name; the same schemas are shared with the client where forms are richer.
 */
export function FormDialog({ title, trigger, triggerVariant = "accent", triggerClassName, fields, action, submitLabel = "Save", onDone, description, triggerIcon }: {
  title: string; trigger: ReactNode; triggerVariant?: "accent" | "primary" | "secondary" | "ghost"; triggerClassName?: string; triggerIcon?: ReactNode;
  fields: FieldSpec[]; action: (form: FormData) => Promise<Result>; submitLabel?: string; onDone?: (data: unknown) => void; description?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <>
      <button type="button" className={triggerClassName ?? buttonClass(triggerVariant, "sm")} onClick={() => { setErrors({}); setOpen(true); }}>{triggerIcon}{trigger}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        {open && (
          <form className="grid gap-4 sm:grid-cols-2" noValidate action={(f) => start(async () => {
            const r = await action(f);
            if (r.ok) { toast(r.message ?? "Saved"); setOpen(false); setErrors({}); router.refresh(); onDone?.(r.data); }
            else { setErrors(r.fields ?? {}); toast(r.error, "bad"); }
          })}>
            {description && <div className="text-sm text-ink-2 sm:col-span-2">{description}</div>}
            {fields.map((f) => {
              const id = `fd-${f.name}`;
              if (f.type === "hidden") return <input key={f.name} type="hidden" name={f.name} value={String(f.defaultValue ?? "")} />;
              if (f.type === "checkbox") return (
                <label key={f.name} className={cn("flex items-center gap-2 text-sm", f.full && "sm:col-span-2")}>
                  <input type="checkbox" name={f.name} value="on" defaultChecked={!!f.defaultValue} /> {f.label}
                </label>
              );
              const dv = f.defaultValue === null || f.defaultValue === undefined ? "" : String(f.defaultValue);
              return (
                <Field key={f.name} label={f.label} htmlFor={id} error={errors[f.name]} hint={f.hint} required={f.required} className={cn((f.full || f.type === "textarea") && "sm:col-span-2")}>
                  {f.type === "select" ? (
                    <Select id={id} name={f.name} defaultValue={dv} invalid={!!errors[f.name]}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                  ) : f.type === "textarea" ? (
                    <Textarea id={id} name={f.name} defaultValue={dv} rows={3} placeholder={f.placeholder} invalid={!!errors[f.name]} />
                  ) : (
                    <Input id={id} name={f.name} type={f.type ?? "text"} defaultValue={dv} placeholder={f.placeholder} inputMode={f.inputMode} invalid={!!errors[f.name]} />
                  )}
                </Field>
              );
            })}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button disabled={pending} variant="accent">{pending ? "Saving…" : submitLabel}</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

/** A one-click server action button with an optional confirm prompt. */
export function ActionButton({ action, children, confirmText, variant = "secondary", className }: { action: () => Promise<Result>; children: ReactNode; confirmText?: string; variant?: "accent" | "primary" | "secondary" | "ghost"; className?: string }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <button type="button" disabled={pending} className={className ?? buttonClass(variant, "sm")} onClick={() => {
      if (confirmText && !confirm(confirmText)) return;
      start(async () => { const r = await action(); if (r.ok) { toast(r.message ?? "Done"); router.refresh(); } else toast(r.error, "bad"); });
    }}>{children}</button>
  );
}
