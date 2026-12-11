"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Keyboard, Plus, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { checkPaperBill, emptyPaperBill, normalizePaperBill, PAPER_BILL_LABELS, PAPER_PAYMENT_MODES, type BillCheck, type PaperBill } from "@/lib/core/paper-bill";
import { savePaperBill } from "../actions";

type Model = { id: string; name: string };
type StockUnit = { id: string; chassisNo: string; motorNo: string; batteryNo: string; model: string; color: string };
type TextKey = keyof typeof PAPER_BILL_LABELS;

const MODE_LABEL: Record<(typeof PAPER_PAYMENT_MODES)[number], string> = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", UPI: "UPI", CHEQUE: "Cheque", CARD: "Card" };
const MONO: TextKey[] = ["chassisNo", "motorNo", "batteryNo", "controllerNo", "chargerNo"];
const SECTIONS: { title: string; keys: TextKey[] }[] = [
  { title: "Bill & customer", keys: ["billNo", "billDate", "customerName", "customerNameEnglish", "phone", "city", "address"] },
  { title: "Vehicle", keys: ["model", "color", "chassisNo", "motorNo", "batteryNo", "batterySpec", "controllerNo", "chargerNo"] },
  { title: "Amounts", keys: ["rate", "gstRate", "gstAmount", "total", "amountPaid", "balanceDue"] },
];
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

async function downscale(file: File, max = 2400): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.92));
}

export function PaperBillScanner({ vision, models, canIssue, canAddStock }: { vision: boolean; models: Model[]; canIssue: boolean; canAddStock: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [small, setSmall] = useState<Blob | null>(null); // downscaled copy: what is read and what is kept
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [bill, setBill] = useState<PaperBill | null>(null);
  const [notBill, setNotBill] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [lookup, setLookup] = useState<{ chassis: string; unit: StockUnit | null } | null>(null);
  const [chosenModel, setModelId] = useState("");
  const [cost, setCost] = useState("");

  const checks = useMemo(() => (bill ? checkPaperBill(normalizePaperBill(bill), today()) : []), [bill]);
  const errors = checks.filter((c) => c.level === "error");
  const byField = (k: string) => checks.filter((c) => c.field === k || c.field.startsWith(`${k}.`));

  // Look the chassis up in stock as it changes, so staff know whether a model and cost are needed.
  const chassis = bill ? bill.chassisNo.replace(/\s+/g, "").toUpperCase() : "";
  useEffect(() => {
    if (chassis.length < 6) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/lookup/units?q=${encodeURIComponent(chassis)}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : [])).then((rows: StockUnit[]) => {
        setLookup({ chassis, unit: rows.find((u) => u.chassisNo === chassis) ?? null });
      }).catch(() => {});
    }, 300);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [chassis]);
  // Pre-select the catalogue model whose name appears in what was written; staff can change it.
  const guessedModel = useMemo(() => {
    const w = (bill?.model ?? "").toLowerCase();
    if (!w) return "";
    return models.find((x) => w.includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(w.split(/\s+/)[0]))?.id ?? "";
  }, [bill?.model, models]);
  const modelId = chosenModel || guessedModel;

  function pick(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setError("Choose a photo (JPG/PNG)."); return; }
    setError(null); setFile(f); setSmall(null); setPreview(URL.createObjectURL(f)); setBill(null); setConfirmed(false);
    downscale(f).then(setSmall).catch(() => setSmall(null));
  }

  async function read() {
    if (!file) return;
    setReading(true); setError(null); setNotBill(false);
    try {
      const fd = new FormData();
      fd.append("file", new File([small ?? await downscale(file)], "bill.jpg", { type: "image/jpeg" }));
      const r = await fetch("/api/ocr/paper-bill", { method: "POST", body: fd });
      const d = await r.json().catch(() => null);
      // 502/504 with no JSON: the proxy gave up, usually while the API server was waking from sleep. It is awake now.
      if (!d) throw new Error(r.status >= 500 ? "The server took too long, usually because it was waking up. Press Read again; it should answer quickly now." : `Reading failed (${r.status}).`);
      if (!r.ok) throw new Error(d.error ?? "Failed");
      setBill(d.bill); setNotBill(!d.isSaleBill); setConfirmed(false);
    } catch (e) { setError((e as Error).message); } finally { setReading(false); }
  }

  const set = (k: TextKey, v: string) => { setBill((b) => (b ? { ...b, [k]: v, uncertain: b.uncertain.filter((u) => u !== k) } : b)); setConfirmed(false); };
  const setPay = (i: number, patch: Partial<PaperBill["payments"][number]>) => { setBill((b) => (b ? { ...b, payments: b.payments.map((p, k) => (k === i ? { ...p, ...patch } : p)), uncertain: b.uncertain.filter((u) => u !== "payments") } : b)); setConfirmed(false); };

  function save(issue: boolean) {
    if (!bill) return;
    if (issue && !confirm("Save and issue this bill? It gets the next invoice number, the vehicle is marked sold and each payment is recorded as a receipt.")) return;
    const fd = new FormData();
    fd.append("bill", JSON.stringify(normalizePaperBill(bill)));
    // Keep the downscaled copy (well under the 4 MB upload limit on the hosting) rather than the phone's original.
    if (file) fd.append("photo", new File([small ?? file], "paper-bill.jpg", { type: small ? "image/jpeg" : file.type }));
    fd.append("modelId", modelId); fd.append("purchasePrice", cost); fd.append("issue", issue ? "1" : "0");
    start(async () => {
      const r = await savePaperBill(fd);
      if (r.ok && r.data) { toast(r.message ?? "Saved"); router.push(`/admin/billing/${r.data.invoiceId}`); router.refresh(); }
      else if (!r.ok) { setError(r.error); toast(r.error, "bad"); }
    });
  }

  const stock = lookup && lookup.chassis === chassis ? lookup.unit : undefined; // undefined = not looked up yet
  const needsStock = stock === null;
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(320px,440px)_1fr]">
      <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
        <Card>
          <CardHeader title="1. Photo of the bill" />
          <div className="space-y-4 p-5">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center text-sm text-ink-2 hover:bg-surface-2">
              <Camera className="size-6" aria-hidden />
              <span>Take a photo or choose an image</span>
              <span className="text-xs text-ink-3">Lay the bill flat, fill the frame, avoid shadows and glare.</span>
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
            </label>
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview */}
            {preview && <a href={preview} target="_blank" rel="noreferrer"><img src={preview} alt="Photo of the paper bill" className="max-h-[32rem] w-full rounded-lg object-contain" /></a>}
            {vision ? (
              <Button variant="accent" className="w-full" disabled={!file || reading} onClick={read}><Sparkles className="size-4" /> {reading ? "Reading handwriting… (up to a minute)" : "Read handwriting with AI"}</Button>
            ) : (
              <Alert tone="warn" title="AI reading is off">Handwriting can only be read with AI, which needs ANTHROPIC_API_KEY on the server. You can still type the bill in below and keep the photo with it.</Alert>
            )}
            {!bill && <Button variant="secondary" className="w-full" onClick={() => { setBill(emptyPaperBill()); setConfirmed(false); }}><Keyboard className="size-4" /> Type it in instead</Button>}
            <p className="text-xs text-ink-3">{vision ? "The photo is sent to Anthropic's Claude API over HTTPS to be read; the app keeps its own encrypted copy on the customer's file when you save." : "The photo is kept, encrypted, on the customer's file when you save."}</p>
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        {error && <Alert tone="bad" title="Not saved">{error}</Alert>}
        {notBill && <Alert tone="warn">This photo does not look like a filled-in sale bill. Check you picked the right image.</Alert>}
        {!bill && !error && <Card><p className="p-6 text-sm text-ink-3">Fields appear here after reading. Every field stays editable, and anything the app doubts is marked.</p></Card>}
        {bill && (
          <>
            <Alert tone={errors.length ? "bad" : checks.length ? "warn" : "good"} title={errors.length ? `${errors.length} thing${errors.length > 1 ? "s" : ""} to fix before saving` : checks.length ? `${checks.length} thing${checks.length > 1 ? "s" : ""} to double-check` : "All checks pass"}>
              {checks.length ? <ul className="mt-1 list-disc space-y-1 pl-5">{checks.map((c, i) => <li key={i}>{c.message}</li>)}</ul> : "Numbers add up and every required field is present. Still compare names and serial numbers with the paper."}
            </Alert>
            {SECTIONS.map((sec) => (
              <Card key={sec.title}>
                <CardHeader title={`2. ${sec.title}`} />
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  {sec.keys.map((k) => <BillField key={k} k={k} value={bill[k]} checks={byField(k)} uncertain={bill.uncertain.includes(k)} onChange={(v) => set(k, v)} />)}
                </div>
              </Card>
            ))}
            <Card>
              <CardHeader title="2. Payments written on the bill" description="One row per dated deposit (जमा). Each becomes its own receipt when the bill is issued." />
              <div className="space-y-3 p-5">
                {byField("payments").map((c, i) => <p key={i} className={c.level === "error" ? "text-sm text-bad" : "text-sm text-warn"}>{c.message}</p>)}
                {bill.payments.map((p, i) => (
                  <div key={i} className="grid items-end gap-3 rounded-xl border border-line p-3 sm:grid-cols-12">
                    <Field label="Amount ₹" htmlFor={`pa${i}`} className="sm:col-span-3"><Input id={`pa${i}`} value={p.amount} inputMode="decimal" onChange={(e) => setPay(i, { amount: e.target.value })} /></Field>
                    <Field label="Date" htmlFor={`pd${i}`} className="sm:col-span-3"><Input id={`pd${i}`} value={p.date} placeholder="DD/MM/YY" onChange={(e) => setPay(i, { date: e.target.value })} /></Field>
                    <Field label="Mode" htmlFor={`pm${i}`} className="sm:col-span-2"><Select id={`pm${i}`} value={p.mode} onChange={(e) => setPay(i, { mode: e.target.value as typeof p.mode })}>{PAPER_PAYMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</Select></Field>
                    <Field label="Note" htmlFor={`pn${i}`} className="sm:col-span-3"><Input id={`pn${i}`} value={p.note} onChange={(e) => setPay(i, { note: e.target.value })} /></Field>
                    <button type="button" aria-label={`Remove payment ${i + 1}`} className="mb-1 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-bad sm:col-span-1" onClick={() => { setBill({ ...bill, payments: bill.payments.filter((_, k) => k !== i) }); setConfirmed(false); }}><Trash2 className="size-4" /></button>
                  </div>
                ))}
                <Button type="button" size="sm" variant="secondary" onClick={() => { setBill({ ...bill, payments: [...bill.payments, { amount: "", date: "", mode: "CASH", note: "" }] }); setConfirmed(false); }}><Plus className="size-4" /> Add payment</Button>
              </div>
            </Card>
            <Card>
              <CardHeader title="2. Notes on the bill" />
              <div className="grid gap-4 p-5">
                <BillField k="remarks" value={bill.remarks} checks={byField("remarks")} uncertain={bill.uncertain.includes("remarks")} onChange={(v) => set("remarks", v)} multiline />
                <BillField k="remarksEnglish" value={bill.remarksEnglish} checks={[]} uncertain={false} onChange={(v) => set("remarksEnglish", v)} multiline />
              </div>
            </Card>
            <Card>
              <CardHeader title="3. Save as a bill" />
              <div className="space-y-4 p-5">
                {stock && <Alert tone="good">Chassis {stock.chassisNo} is in stock: {stock.model}, {stock.color}. It will be used for this bill.</Alert>}
                {needsStock && (canAddStock ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <p className="text-sm text-ink-2 sm:col-span-2">Chassis {chassis} is not in stock yet. It will be added to stock and sold on this bill.</p>
                    <Field label="Model in catalogue" htmlFor="pb-catalogue-model" required><Select id="pb-catalogue-model" value={modelId} onChange={(e) => setModelId(e.target.value)}><option value="">Choose…</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                    <Field label="Purchase cost ₹ (excl. GST)" htmlFor="pb-cost" hint="Used for profit reports. Not printed." required><Input id="pb-cost" value={cost} inputMode="decimal" onChange={(e) => setCost(e.target.value)} /></Field>
                  </div>
                ) : <Alert tone="warn">Chassis {chassis} is not in stock. Ask a manager to add it to stock, or to save this bill.</Alert>)}
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                  <span>I have compared every field, especially the mobile, chassis, motor and battery numbers and the amounts, with the paper bill.</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {canIssue && <Button variant="accent" disabled={pending || !confirmed || errors.length > 0} onClick={() => save(true)}><CheckCircle2 className="size-4" /> {pending ? "Saving…" : "Save & issue bill"}</Button>}
                  <Button variant="secondary" disabled={pending || !confirmed || errors.length > 0} onClick={() => save(false)}>Save as draft</Button>
                </div>
                <p className="text-xs text-ink-3">Issuing assigns the next system invoice number; the paper bill number is printed in the notes. A draft keeps the payments in its notes; record them as receipts after issuing.</p>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

function BillField({ k, value, checks, uncertain, onChange, multiline }: { k: TextKey; value: string; checks: BillCheck[]; uncertain: boolean; onChange: (v: string) => void; multiline?: boolean }) {
  const bad = checks.some((c) => c.level === "error");
  const warn = !bad && (checks.length > 0 || uncertain);
  const label = <span className="flex items-center gap-2">{PAPER_BILL_LABELS[k]}{bad ? <Badge tone="bad">fix</Badge> : warn ? <Badge tone="warn"><TriangleAlert className="mr-1 inline size-3" />check</Badge> : null}</span>;
  const id = `pb-${k}`;
  const wide = k === "address" || multiline;
  return (
    <Field label={label} htmlFor={id} error={checks.find((c) => c.level === "error")?.message} hint={checks.find((c) => c.level === "warn")?.message} className={wide ? "sm:col-span-2" : ""}>
      {multiline ? <Textarea id={id} rows={2} value={value} onChange={(e) => onChange(e.target.value)} lang="hi" />
        : <Input id={id} value={value} invalid={bad} onChange={(e) => onChange(e.target.value)} className={MONO.includes(k) ? "font-mono" : ""} inputMode={["phone", "rate", "gstRate", "gstAmount", "total", "amountPaid", "balanceDue"].includes(k) ? "decimal" : undefined} />}
    </Field>
  );
}
