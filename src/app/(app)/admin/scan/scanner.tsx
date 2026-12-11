"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Copy, Sparkles, ScanText } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { extractFields, type DocKind, type ExtractedField } from "@/lib/core/ocr-parse";

const KINDS: [DocKind, string][] = [["auto", "Detect automatically"], ["aadhaar", "Aadhaar card"], ["pan", "PAN card"], ["chassis_plate", "Chassis / motor / battery plate"], ["invoice", "Supplier invoice"], ["rc", "RC book"], ["insurance", "Insurance policy"]];
const CUSTOMER_KEYS = ["name", "phone", "dob", "aadhaar", "pan", "pincode", "city", "addressLine"];

/** Downscale big phone photos before OCR: faster, and well within the AI route's 5 MB cap. */
async function downscale(file: File, max = 2000): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.9));
}

/**
 * Loads the self-hosted UMD build of tesseract.js from /ocr at runtime. (Bundling the ESM build with
 * Turbopack produced a worker that stalled at "recognizing text"; the prebuilt bundle is what upstream tests.)
 */
type TesseractNS = typeof import("tesseract.js");
function loadTesseract(): Promise<TesseractNS> {
  const w = window as unknown as { Tesseract?: TesseractNS };
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "/ocr/tesseract.min.js"; s.async = true;
    s.onload = () => (w.Tesseract ? res(w.Tesseract) : rej(new Error("Tesseract failed to load")));
    s.onerror = () => rej(new Error("Tesseract failed to load"));
    document.head.appendChild(s);
  });
}

const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });

export function Scanner({ vision }: { vision: boolean }) {
  const [kind, setKind] = useState<DocKind>("auto");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "ocr" | "ai">(null);
  const [progress, setProgress] = useState(0);
  const [raw, setRaw] = useState("");
  const [fields, setFields] = useState<ExtractedField[]>([]);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  function pick(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setError("Choose a photo (JPG/PNG). For PDFs, take a screenshot of the page."); return; }
    setError(null); setFile(f); setFields([]); setRaw("");
    setPreview(URL.createObjectURL(f));
  }

  async function runOcr() {
    if (!file) return;
    setBusy("ocr"); setError(null); setProgress(0);
    try {
      const { createWorker } = await loadTesseract();
      const worker = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr", cacheMethod: "none", errorHandler: (e: unknown) => console.error("[ocr]", e), logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") setProgress(Math.round(m.progress * 100)); } });
      const small = await downscale(file); const du = await blobToDataUrl(small); const { data } = await worker.recognize(du);
      await worker.terminate();
      setRaw(data.text);
      const f = extractFields(data.text, kind);
      setFields(f);
      if (!f.length) setError("Text was read, but no known fields were found. Try a sharper, well-lit photo held flat, or AI reading.");
    } catch (e) {
      console.error(e); setError("On-device OCR could not run in this browser (it downloads its language data the first time). Check the connection and try again.");
    } finally { setBusy(null); }
  }

  async function runAi() {
    if (!file) return;
    setBusy("ai"); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", new File([await downscale(file)], "scan.jpg", { type: "image/jpeg" }));
      const r = await fetch("/api/ocr/vision", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Failed");
      setFields(d.fields); setRaw(`(AI reading — detected: ${d.documentType})`);
      if (!d.fields.length) setError("Nothing readable was found in this photo.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  const val = (k: string) => fields.find((f) => f.key === k)?.value ?? "";
  const setVal = (i: number, value: string) => setFields((xs) => xs.map((x, k) => (k === i ? { ...x, value } : x)));

  function toCustomer() {
    const map: Record<string, string> = { name: val("name"), phone: val("phone"), dob: val("dob"), aadhaar: val("aadhaar").replace(/\D/g, "").length === 12 ? val("aadhaar").replace(/\D/g, "") : "", pan: val("pan"), pincode: val("pincode"), city: val("city"), addressLine: val("address") };
    sessionStorage.setItem("bb-scan-prefill", JSON.stringify(Object.fromEntries(Object.entries(map).filter(([k, v]) => v && CUSTOMER_KEYS.includes(k)))));
    router.push("/admin/customers/new");
  }

  const hasPerson = ["name", "aadhaar", "pan"].some((k) => val(k));
  const chassis = val("chassisNo");
  return (
    <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
      <Card>
        <CardHeader title="1. Photo" />
        <div className="space-y-4 p-5">
          <Field label="Document type" htmlFor="kind"><Select id="kind" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center text-sm text-ink-2 hover:bg-surface-2">
            <Camera className="size-6" aria-hidden />
            <span>Take a photo or choose an image</span>
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview, nothing for next/image to optimise */}
          {preview && <img src={preview} alt="Selected document" className="max-h-72 w-full rounded-lg object-contain" />}
          <div className="grid gap-2">
            <Button variant="accent" disabled={!file || !!busy} onClick={runOcr}><ScanText className="size-4" /> {busy === "ocr" ? `Reading on this device… ${progress}%` : "Read on this device (free, private)"}</Button>
            {vision && <Button variant="secondary" disabled={!file || !!busy} onClick={runAi}><Sparkles className="size-4" /> {busy === "ai" ? "Reading with AI…" : "Read with AI (better on blurry photos)"}</Button>}
          </div>
          <p className="text-xs text-ink-3">On-device reading uses Tesseract in your browser; the photo never leaves this device. {vision ? "AI reading sends the photo to Anthropic's Claude API over HTTPS for this one request; the app does not store it." : "AI reading is off (no API key configured)."}</p>
        </div>
      </Card>
      <Card>
        <CardHeader title="2. Check what was read" description="High = passed a checksum (Aadhaar Verhoeff, PAN/GSTIN format and check digit). Anything else: compare with the document." />
        <div className="space-y-4 p-5">
          {error && <Alert tone="warn">{error}</Alert>}
          {!fields.length && !error && <p className="text-sm text-ink-3">Fields appear here after reading.</p>}
          {fields.map((f, i) => (
            <div key={f.key} className="flex items-end gap-2">
              <Field label={<span className="flex items-center gap-2">{f.label}<Badge tone={f.confidence === "high" ? "good" : f.confidence === "medium" ? "warn" : "bad"}>{f.confidence}</Badge></span>} htmlFor={`f-${f.key}`} className="flex-1">
                <Input id={`f-${f.key}`} value={f.value} onChange={(e) => setVal(i, e.target.value)} className={["aadhaar", "pan", "chassisNo", "motorNo", "batteryNo", "gstin"].includes(f.key) ? "font-mono" : ""} />
              </Field>
              <button type="button" aria-label={`Copy ${f.label}`} className="mb-1 rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink" onClick={() => { navigator.clipboard.writeText(f.value); toast("Copied"); }}><Copy className="size-4" /></button>
            </div>
          ))}
          {fields.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {hasPerson && <Button variant="accent" onClick={toCustomer}>Create customer from this</Button>}
              {chassis && <Button variant="secondary" onClick={() => router.push(`/admin/search?q=${encodeURIComponent(chassis)}`)}>Find vehicle {chassis}</Button>}
              {chassis && <Button variant="secondary" onClick={() => router.push(`/admin/inventory?q=${encodeURIComponent(chassis.slice(-6))}`)}>Open stock</Button>}
              {val("invoiceNo") && <Button variant="secondary" onClick={() => router.push("/admin/suppliers")}>Record supplier bill</Button>}
            </div>
          )}
          {raw && <details className="text-xs"><summary className="cursor-pointer text-ink-2">Raw text</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-3">{raw}</pre></details>}
        </div>
      </Card>
    </div>
  );
}
