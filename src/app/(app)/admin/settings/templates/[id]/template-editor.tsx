"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { InvoiceView } from "@/components/invoice-view";
import type { InvoiceDoc } from "@/lib/invoice-doc";
import type { TemplateConfig } from "@/lib/invoice-template";
import { saveTemplate } from "../../actions";

const SHOW_LABELS: Record<keyof TemplateConfig["show"], string> = {
  logo: "Logo", hsn: "HSN column", discount: "Discount column", vehicleDetails: "Chassis/motor/battery details", gstSummary: "HSN-wise GST summary",
  amountInWords: "Amount in words", bankDetails: "Bank details", upi: "UPI ID", warranty: "Warranty text", signature: "Signature & stamp", customerGstin: "Customer GSTIN",
};

export function TemplateEditor({ id, name: initialName, isDefault: initialDefault, initial, doc }: { id?: string; name: string; isDefault: boolean; initial: TemplateConfig; doc: InvoiceDoc }) {
  const [t, setT] = useState<TemplateConfig>(initial);
  const [name, setName] = useState(initialName);
  const [isDefault, setIsDefault] = useState(initialDefault);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const set = <K extends keyof TemplateConfig>(k: K, v: TemplateConfig[K]) => setT((x) => ({ ...x, [k]: v }));

  function onLogo(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) return toast("Logo must be PNG or JPEG", "bad");
    if (file.size > 150_000) return toast("Logo must be under 150 KB — export a smaller PNG", "bad");
    const r = new FileReader();
    r.onload = () => set("logoDataUrl", String(r.result));
    r.readAsDataURL(file);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <Card>
        <CardHeader title="Design" />
        <div className="grid gap-4 p-5">
          <Field label="Template name" htmlFor="tn"><Input id="tn" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /> Use as default for new bills</label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Layout" htmlFor="lay"><Select id="lay" value={t.layout} onChange={(e) => set("layout", e.target.value as TemplateConfig["layout"])}><option value="classic">Classic</option><option value="minimal">Minimal</option><option value="bold">Bold header</option></Select></Field>
            <Field label="PDF font" htmlFor="font"><Select id="font" value={t.font} onChange={(e) => set("font", e.target.value as TemplateConfig["font"])}><option value="Inter">Inter</option><option value="NotoSans">Noto Sans</option></Select></Field>
            <Field label="Primary colour" htmlFor="pc"><Input id="pc" type="color" value={t.primary} onChange={(e) => set("primary", e.target.value)} className="h-10 p-1" /></Field>
            <Field label="Accent colour" htmlFor="ac"><Input id="ac" type="color" value={t.accent} onChange={(e) => set("accent", e.target.value)} className="h-10 p-1" /></Field>
          </div>
          <Field label="Document title" htmlFor="ti"><Input id="ti" value={t.title} onChange={(e) => set("title", e.target.value)} /></Field>
          <Field label="Logo (PNG/JPEG, under 150 KB)" htmlFor="logo">
            <div className="flex items-center gap-3">
              <Input id="logo" type="file" accept="image/png,image/jpeg" onChange={(e) => onLogo(e.target.files?.[0])} />
              {t.logoDataUrl && <Button type="button" variant="ghost" size="sm" onClick={() => set("logoDataUrl", null)}>Remove</Button>}
            </div>
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Show on the bill</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(SHOW_LABELS) as (keyof TemplateConfig["show"])[]).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={t.show[k]} onChange={(e) => set("show", { ...t.show, [k]: e.target.checked })} /> {SHOW_LABELS[k]}</label>
              ))}
            </div>
          </fieldset>
          <Field label="Warranty text" htmlFor="wt"><Textarea id="wt" rows={3} value={t.warrantyText} onChange={(e) => set("warrantyText", e.target.value)} /></Field>
          <Field label="Terms (one per line)" htmlFor="terms"><Textarea id="terms" rows={5} value={t.terms.join("\n")} onChange={(e) => set("terms", e.target.value.split("\n").filter((x) => x.trim()).slice(0, 10))} /></Field>
          <Field label="Footer note" htmlFor="fn"><Input id="fn" value={t.footerNote} onChange={(e) => set("footerNote", e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Signature line" htmlFor="sl"><Input id="sl" value={t.signatureLabel} onChange={(e) => set("signatureLabel", e.target.value)} /></Field>
            <Field label="Under signature" htmlFor="st"><Input id="st" value={t.stampText} onChange={(e) => set("stampText", e.target.value)} /></Field>
          </div>
          <Button variant="accent" disabled={pending} onClick={() => start(async () => {
            const r = await saveTemplate({ id, name, isDefault, config: t });
            if (r.ok) { toast("Template saved"); if (!id && r.data) router.replace(`/admin/settings/templates/${r.data.id}`); router.refresh(); } else toast(r.error, "bad");
          })}>{pending ? "Saving…" : "Save template"}</Button>
        </div>
      </Card>
      <div className="overflow-x-auto rounded-2xl border border-line bg-white p-2 shadow-sm">
        <InvoiceView doc={{ ...doc, title: t.title }} t={t} />
      </div>
    </div>
  );
}
