"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bike, Plus, Search, Trash2, UserPlus } from "lucide-react";
import { Alert, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { computeInvoice, INDIAN_STATES, isInterState, type LineKind } from "@/lib/core/gst";
import { buildSchedule } from "@/lib/core/emi";
import { D, formatINR } from "@/lib/core/money";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL, fieldErrors, invoiceSchema, type InvoiceInput } from "@/lib/validation";
import { saveInvoice } from "@/app/(app)/admin/billing/actions";

export type EditorLine = { kind: LineKind; description: string; details: string; hsn: string; qty: string; rate: string; discount: string; gstRate: string; unitId: string };
export type EditorCustomer = { id: string; name: string; phone: string; city?: string | null; stateCode?: string | null };
export type EditorInitial = {
  id?: string; status?: "DRAFT" | "ISSUED"; number?: string | null; customer: EditorCustomer | null;
  invoiceDate: string; placeOfSupply: string; pricesIncludeGst: boolean; paymentMode: (typeof PAYMENT_MODES)[number];
  notes: string; templateId: string; items: EditorLine[];
  sale: Record<string, string>; emi: Record<string, string> | null; initialPayment: { amount: string; mode: string; reference: string };
  hasEmiPlan?: boolean;
};

type Unit = { id: string; label: string; model: string; variant: string | null; color: string; chassisNo: string; motorNo: string | null; batteryNo: string | null; chargerNo: string | null; price: string; hsn: string; gstRate: string; status: string };

const KIND_LABEL: Record<LineKind, string> = {
  VEHICLE: "Vehicle", ACCESSORY: "Accessory", SERVICE: "Service / labour", BATTERY: "Battery", CHARGER: "Charger",
  INSURANCE: "Insurance", REGISTRATION: "RTO / registration", OTHER_CHARGE: "Other charge",
};
const QUICK: Partial<EditorLine>[] = [
  { kind: "ACCESSORY", description: "Helmet (ISI)", hsn: "6506", rate: "1200", gstRate: "18" },
  { kind: "ACCESSORY", description: "Seat cover & floor mat", hsn: "8714", rate: "650", gstRate: "28" },
  { kind: "CHARGER", description: "Extra portable charger", hsn: "8504", rate: "4500", gstRate: "18" },
  { kind: "INSURANCE", description: "Insurance premium (1+5 yr)", hsn: "", rate: "4800", gstRate: "0" },
  { kind: "REGISTRATION", description: "RTO registration & number plate", hsn: "", rate: "1500", gstRate: "0" },
  { kind: "SERVICE", description: "Extended warranty (2 yr)", hsn: "9987", rate: "2500", gstRate: "18" },
];
const blankLine = (p: Partial<EditorLine> = {}): EditorLine => ({ kind: "ACCESSORY", description: "", details: "", hsn: "", qty: "1", rate: "", discount: "", gstRate: "18", unitId: "", ...p });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const nextMonth = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); };

export function BillEditor({ initial, agencyStateCode, templates, staff, canIssue }: {
  initial: EditorInitial; agencyStateCode: string; templates: { id: string; name: string }[]; staff: { id: string; name: string }[]; canIssue: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const amend = initial.status === "ISSUED";
  const [customer, setCustomer] = useState<EditorCustomer | null>(initial.customer);
  const [invoiceDate, setInvoiceDate] = useState(initial.invoiceDate);
  const [pos, setPos] = useState(initial.placeOfSupply);
  const [inclusive, setInclusive] = useState(initial.pricesIncludeGst);
  const [paymentMode, setPaymentMode] = useState(initial.paymentMode);
  const [items, setItems] = useState<EditorLine[]>(initial.items.length ? initial.items : [blankLine({ kind: "VEHICLE", gstRate: "5", hsn: "8711" })]);
  const [notes, setNotes] = useState(initial.notes);
  const [templateId, setTemplateId] = useState(initial.templateId);
  const [sale, setSale] = useState<Record<string, string>>(initial.sale);
  const [emiOn, setEmiOn] = useState(!!initial.emi);
  const [emi, setEmi] = useState<Record<string, string>>(initial.emi ?? { downPayment: "", annualRate: "14", method: "FLAT", tenureMonths: "12", firstDueDate: nextMonth(initial.invoiceDate), processingFee: "999", lateFeeType: "FIXED", lateFeeValue: "200", graceDays: "3" });
  const [pay, setPay] = useState(initial.initialPayment);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // When the customer changes, default the place of supply to their state.
  const pickCustomer = (c: EditorCustomer | null) => { setCustomer(c); if (c?.stateCode && !amend) setPos(c.stateCode); };
  const toggleEmi = (on: boolean) => { setEmiOn(on); if (on) setPaymentMode("IN_HOUSE_EMI"); else if (paymentMode === "IN_HOUSE_EMI") setPaymentMode("CASH"); };

  const interState = isInterState(agencyStateCode, pos);
  const totals = useMemo(() => {
    try {
      return computeInvoice(items.filter((i) => i.description && i.rate && Number(i.qty) > 0).map((i) => ({ ...i, discount: i.discount || "0" })), { inclusive, interState });
    } catch { return null; }
  }, [items, inclusive, interState]);

  const schedule = useMemo(() => {
    if (!emiOn || !totals || !emi.downPayment) return null;
    try {
      const principal = totals.total.minus(D(emi.downPayment));
      if (principal.lte(0)) return null;
      return buildSchedule({ principal, annualRate: emi.annualRate || "0", tenureMonths: Number(emi.tenureMonths), method: emi.method as "FLAT" | "REDUCING", firstDueDate: new Date(`${emi.firstDueDate}T00:00:00Z`) });
    } catch { return null; }
  }, [emiOn, emi, totals]);

  const setLine = (i: number, patch: Partial<EditorLine>) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  function payload(): InvoiceInput {
    return {
      customerId: customer?.id ?? "", invoiceDate, placeOfSupply: pos, pricesIncludeGst: inclusive, paymentMode, notes, templateId,
      items: items.filter((i) => i.description || i.rate).map((i) => ({ ...i })) as InvoiceInput["items"],
      sale, emi: emiOn ? (emi as unknown as InvoiceInput["emi"]) : undefined,
      initialPayment: !emiOn && pay.amount ? (pay as InvoiceInput["initialPayment"]) : emiOn ? { amount: "", mode: pay.mode as "CASH", reference: pay.reference } : undefined,
    };
  }

  function submit(mode: "draft" | "issue" | "amend") {
    const input = payload();
    const parsed = invoiceSchema.safeParse(input);
    if (!parsed.success) { setErrors(fieldErrors(parsed.error)); setFormError("Please fix the highlighted fields."); return; }
    if (mode === "amend" && reason.trim().length < 5) { setErrors({ reason: "Say why the issued bill is changing (min 5 characters)" }); return; }
    if (mode === "issue" && !confirm("Issue this invoice? A permanent invoice number will be assigned and the vehicle marked sold.")) return;
    setErrors({}); setFormError(null);
    start(async () => {
      const r = await saveInvoice({ id: initial.id, mode, input, reason });
      if (r.ok && r.data) { toast(r.message ?? "Saved"); router.push(`/admin/billing/${r.data.id}`); router.refresh(); }
      else if (!r.ok) { setErrors(r.fields ?? {}); setFormError(r.error); toast(r.error, "bad"); }
    });
  }

  const err = (k: string) => errors[k];

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        {formError && <Alert tone="bad" title="Not saved">{formError}</Alert>}
        {amend && <Alert tone="warn" title={`Amending ${initial.number}`}>The previous version is kept in the history. The customer and vehicle cannot change{initial.hasEmiPlan ? "; amounts are locked because this sale has an EMI plan" : ""}.</Alert>}

        <Card>
          <CardHeader title="Customer & invoice" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <CustomerPicker value={customer} onChange={pickCustomer} disabled={amend} error={err("customerId")} />
            </div>
            <Field label="Invoice date" htmlFor="invoiceDate" error={err("invoiceDate")} required>
              <Input id="invoiceDate" type="date" value={invoiceDate} max={today()} onChange={(e) => setInvoiceDate(e.target.value)} />
            </Field>
            <Field label="Place of supply" htmlFor="pos" error={err("placeOfSupply")} hint={interState ? "Different state → IGST" : "Same state → CGST + SGST"} required>
              <Select id="pos" value={pos} onChange={(e) => setPos(e.target.value)}>
                <option value="">Choose state…</option>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}
              </Select>
            </Field>
            <Field label="Prices entered" htmlFor="incl">
              <Select id="incl" value={inclusive ? "1" : "0"} onChange={(e) => setInclusive(e.target.value === "1")}>
                <option value="1">Including GST (on-road style)</option>
                <option value="0">Excluding GST (GST added on top)</option>
              </Select>
            </Field>
            <Field label="Bill template" htmlFor="tpl">
              <Select id="tpl" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Default template</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Items" description="One vehicle per invoice. Insurance and RTO are shown separately and carry no GST." />
          <div className="space-y-3 p-5">
            {err("items") && <p className="text-sm text-bad">{err("items")}</p>}
            {items.map((l, i) => (
              <div key={i} className="rounded-xl border border-line bg-surface p-3">
                <div className="grid gap-3 sm:grid-cols-12">
                  <Field label="Type" htmlFor={`k${i}`} className="sm:col-span-3">
                    <Select id={`k${i}`} value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value as LineKind, ...(e.target.value === "INSURANCE" || e.target.value === "REGISTRATION" ? { gstRate: "0", hsn: "" } : {}) })}>
                      {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Field>
                  {l.kind === "VEHICLE" ? (
                    <div className="sm:col-span-9">
                      <UnitPicker line={l} disabled={amend} error={err(`items.${i}.unitId`) ?? err(`items.${i}.description`)} onPick={(u) => setLine(i, {
                        unitId: u.id, description: `${u.model}${u.variant ? ` ${u.variant}` : ""}`, rate: u.price, hsn: u.hsn, gstRate: u.gstRate,
                        details: [`Colour: ${u.color}`, `Chassis: ${u.chassisNo}`, u.motorNo && `Motor: ${u.motorNo}`, u.batteryNo && `Battery: ${u.batteryNo}`, u.chargerNo && `Charger: ${u.chargerNo}`].filter(Boolean).join(" · "),
                      })} />
                    </div>
                  ) : (
                    <Field label="Description" htmlFor={`d${i}`} error={err(`items.${i}.description`)} className="sm:col-span-9">
                      <Input id={`d${i}`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="e.g. Helmet" />
                    </Field>
                  )}
                  <Field label="HSN/SAC" htmlFor={`h${i}`} error={err(`items.${i}.hsn`)} className="sm:col-span-2">
                    <Input id={`h${i}`} value={l.hsn} inputMode="numeric" onChange={(e) => setLine(i, { hsn: e.target.value })} />
                  </Field>
                  <Field label="Qty" htmlFor={`q${i}`} error={err(`items.${i}.qty`)} className="sm:col-span-2">
                    <Input id={`q${i}`} value={l.qty} inputMode="decimal" disabled={l.kind === "VEHICLE"} onChange={(e) => setLine(i, { qty: e.target.value })} />
                  </Field>
                  <Field label={`Rate ${inclusive ? "(incl. GST)" : "(excl. GST)"}`} htmlFor={`r${i}`} error={err(`items.${i}.rate`)} className="sm:col-span-3">
                    <Input id={`r${i}`} value={l.rate} inputMode="decimal" onChange={(e) => setLine(i, { rate: e.target.value })} />
                  </Field>
                  <Field label="Discount ₹" htmlFor={`ds${i}`} error={err(`items.${i}.discount`)} className="sm:col-span-2">
                    <Input id={`ds${i}`} value={l.discount} inputMode="decimal" onChange={(e) => setLine(i, { discount: e.target.value })} placeholder="0" />
                  </Field>
                  <Field label="GST %" htmlFor={`g${i}`} className="sm:col-span-2">
                    <Select id={`g${i}`} value={l.gstRate} onChange={(e) => setLine(i, { gstRate: e.target.value })} disabled={l.kind === "INSURANCE" || l.kind === "REGISTRATION"}>
                      {["0", "5", "12", "18", "28"].map((g) => <option key={g} value={g}>{g}%</option>)}
                    </Select>
                  </Field>
                  {l.kind !== "VEHICLE" && (
                    <Field label="Details (optional)" htmlFor={`dt${i}`} className="sm:col-span-12">
                      <Input id={`dt${i}`} value={l.details} onChange={(e) => setLine(i, { details: e.target.value })} />
                    </Field>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-ink-3">{totals?.lines.find((x) => x.description === l.description && x.rate.eq(D(l.rate || 0))) ? `Line total ${formatINR(totals.lines.find((x) => x.description === l.description && x.rate.eq(D(l.rate || 0)))!.total)}` : ""}</span>
                  <button type="button" onClick={() => setItems((xs) => xs.filter((_, k) => k !== i))} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-ink-3 hover:bg-surface-2 hover:text-bad" aria-label={`Remove line ${i + 1}`}><Trash2 className="size-4" /> Remove</button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setItems((xs) => [...xs, blankLine()])}><Plus className="size-4" /> Add line</Button>
              {!items.some((x) => x.kind === "VEHICLE") && <Button type="button" variant="secondary" size="sm" onClick={() => setItems((xs) => [blankLine({ kind: "VEHICLE", gstRate: "5", hsn: "8711" }), ...xs])}><Bike className="size-4" /> Add vehicle</Button>}
              {QUICK.map((q) => (
                <button key={q.description} type="button" onClick={() => setItems((xs) => [...xs, blankLine(q)])} className="rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:bg-surface-2">+ {q.description}</button>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 text-sm font-medium">How is the customer paying?</legend>
              <div className="flex flex-wrap gap-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5">
                  <input type="radio" name="paytype" checked={!emiOn} onChange={() => toggleEmi(false)} disabled={amend} /> Full payment / bank finance
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/5">
                  <input type="radio" name="paytype" checked={emiOn} onChange={() => toggleEmi(true)} disabled={amend} /> In-house EMI
                </label>
              </div>
            </fieldset>
            {!emiOn ? (
              <>
                <Field label="Payment mode" htmlFor="pm">
                  <Select id="pm" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}>
                    {PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI").map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}
                  </Select>
                </Field>
                {!amend && (
                  <Field label="Amount received now ₹" htmlFor="pa" error={err("initialPayment.amount")} hint="Leave blank if nothing is received yet. Part payments are fine.">
                    <div className="flex gap-2">
                      <Input id="pa" value={pay.amount} inputMode="decimal" onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                      {totals && <Button type="button" variant="secondary" size="sm" onClick={() => setPay({ ...pay, amount: totals.total.toFixed(0), mode: paymentMode === "FINANCE" ? "BANK_TRANSFER" : paymentMode })}>Full</Button>}
                    </div>
                  </Field>
                )}
                {!amend && pay.amount && (
                  <>
                    <Field label="Received via" htmlFor="pmode">
                      <Select id="pmode" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })}>
                        {PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI" && m !== "FINANCE").map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}
                      </Select>
                    </Field>
                    <Field label="Reference (UTR / cheque no.)" htmlFor="pref"><Input id="pref" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
                  </>
                )}
                {paymentMode === "FINANCE" && (
                  <>
                    <Field label="Financer (bank / NBFC)" htmlFor="fin"><Input id="fin" value={sale.financerName ?? ""} onChange={(e) => setSale({ ...sale, financerName: e.target.value })} /></Field>
                    <Field label="Loan amount ₹" htmlFor="loan" error={err("sale.loanAmount")}><Input id="loan" value={sale.loanAmount ?? ""} inputMode="decimal" onChange={(e) => setSale({ ...sale, loanAmount: e.target.value })} /></Field>
                  </>
                )}
              </>
            ) : (
              <>
                <Field label="Down payment ₹" htmlFor="dp" error={err("emi.downPayment")} required><Input id="dp" value={emi.downPayment} inputMode="decimal" disabled={amend} onChange={(e) => setEmi({ ...emi, downPayment: e.target.value })} /></Field>
                <Field label="Down payment received via" htmlFor="dpm">
                  <Select id="dpm" value={pay.mode} disabled={amend} onChange={(e) => setPay({ ...pay, mode: e.target.value })}>
                    {PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI" && m !== "FINANCE").map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}
                  </Select>
                </Field>
                <Field label="Interest % p.a." htmlFor="rate" error={err("emi.annualRate")}><Input id="rate" value={emi.annualRate} inputMode="decimal" disabled={amend} onChange={(e) => setEmi({ ...emi, annualRate: e.target.value })} /></Field>
                <Field label="Method" htmlFor="meth">
                  <Select id="meth" value={emi.method} disabled={amend} onChange={(e) => setEmi({ ...emi, method: e.target.value })}>
                    <option value="FLAT">Flat (interest on full amount)</option><option value="REDUCING">Reducing balance</option>
                  </Select>
                </Field>
                <Field label="Tenure (months)" htmlFor="ten" error={err("emi.tenureMonths")}>
                  <Select id="ten" value={emi.tenureMonths} disabled={amend} onChange={(e) => setEmi({ ...emi, tenureMonths: e.target.value })}>
                    {[3, 6, 9, 12, 15, 18, 24, 30, 36].map((n) => <option key={n} value={n}>{n} months</option>)}
                  </Select>
                </Field>
                <Field label="First EMI date" htmlFor="fd" error={err("emi.firstDueDate")}><Input id="fd" type="date" value={emi.firstDueDate} min={invoiceDate} disabled={amend} onChange={(e) => setEmi({ ...emi, firstDueDate: e.target.value })} /></Field>
                <Field label="Processing fee ₹" htmlFor="pf"><Input id="pf" value={emi.processingFee} inputMode="decimal" disabled={amend} onChange={(e) => setEmi({ ...emi, processingFee: e.target.value })} /></Field>
                <Field label="Late fee rule" htmlFor="lft">
                  <div className="flex gap-2">
                    <Select id="lft" value={emi.lateFeeType} disabled={amend} onChange={(e) => setEmi({ ...emi, lateFeeType: e.target.value })}>
                      <option value="NONE">None</option><option value="FIXED">Fixed ₹ per instalment</option><option value="PERCENT_OF_DUE">% of overdue amount</option><option value="PER_DAY">₹ per day late</option>
                    </Select>
                    {emi.lateFeeType !== "NONE" && <Input aria-label="Late fee value" value={emi.lateFeeValue} className="w-24" disabled={amend} onChange={(e) => setEmi({ ...emi, lateFeeValue: e.target.value })} />}
                  </div>
                </Field>
                <Field label="Grace days" htmlFor="gd"><Input id="gd" value={emi.graceDays} inputMode="numeric" disabled={amend} onChange={(e) => setEmi({ ...emi, graceDays: e.target.value })} /></Field>
              </>
            )}
          </div>
          {emiOn && schedule && (
            <div className="border-t border-line p-5">
              <p className="mb-3 text-sm"><strong>{formatINR(schedule.emi)}</strong> × {emi.tenureMonths} months · total interest {formatINR(schedule.totalInterest)} · total payable {formatINR(schedule.totalPayable)}</p>
              <details>
                <summary className="cursor-pointer text-sm text-ink-2">Show schedule</summary>
                <div className="mt-2 max-h-64 overflow-auto">
                  <table className="w-full text-sm"><thead><tr className="text-left text-ink-3"><th className="py-1">#</th><th>Due</th><th className="text-right">Principal</th><th className="text-right">Interest</th><th className="text-right">EMI</th><th className="text-right">Balance</th></tr></thead>
                    <tbody>{schedule.rows.map((r) => <tr key={r.number} className="border-t border-line num"><td className="py-1">{r.number}</td><td>{r.dueDate.toISOString().slice(0, 10)}</td><td className="text-right">{formatINR(r.principal)}</td><td className="text-right">{formatINR(r.interest)}</td><td className="text-right">{formatINR(r.amount)}</td><td className="text-right">{formatINR(r.closingBalance)}</td></tr>)}</tbody>
                  </table>
                </div>
              </details>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Sale paperwork" description="Optional now; can be completed later from the paperwork tracker." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Salesperson" htmlFor="sp">
              <Select id="sp" value={sale.salespersonId ?? ""} onChange={(e) => setSale({ ...sale, salespersonId: e.target.value })}>
                <option value="">Me</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Insurer" htmlFor="ins"><Input id="ins" value={sale.insurer ?? ""} onChange={(e) => setSale({ ...sale, insurer: e.target.value })} /></Field>
            <Field label="Policy number" htmlFor="pol"><Input id="pol" value={sale.policyNo ?? ""} onChange={(e) => setSale({ ...sale, policyNo: e.target.value })} /></Field>
            <Field label="Insurance expiry" htmlFor="iexp" error={err("sale.insuranceExpiry")}><Input id="iexp" type="date" value={sale.insuranceExpiry ?? ""} onChange={(e) => setSale({ ...sale, insuranceExpiry: e.target.value })} /></Field>
            <Field label="Subsidy scheme" htmlFor="sub"><Input id="sub" value={sale.subsidyScheme ?? ""} placeholder="e.g. PM E-DRIVE" onChange={(e) => setSale({ ...sale, subsidyScheme: e.target.value })} /></Field>
            <Field label="Subsidy amount ₹" htmlFor="suba" error={err("sale.subsidyAmount")}><Input id="suba" value={sale.subsidyAmount ?? ""} inputMode="decimal" onChange={(e) => setSale({ ...sale, subsidyAmount: e.target.value })} /></Field>
            <Field label="Notes printed on the bill" htmlFor="notes" className="sm:col-span-2"><Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </Card>
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <Card>
          <CardHeader title="Totals" description={interState ? "IGST (inter-state)" : "CGST + SGST (intra-state)"} />
          <dl className="space-y-2 p-5 text-sm num">
            <Row k="Taxable value" v={totals ? formatINR(totals.subtotal) : "—"} />
            {totals && totals.discountTotal.gt(0) && <Row k="Discount" v={`− ${formatINR(totals.discountTotal)}`} />}
            {interState ? <Row k="IGST" v={totals ? formatINR(totals.igst) : "—"} /> : <><Row k="CGST" v={totals ? formatINR(totals.cgst) : "—"} /><Row k="SGST" v={totals ? formatINR(totals.sgst) : "—"} /></>}
            {totals && totals.nonTaxable.gt(0) && <Row k="Insurance / RTO" v={formatINR(totals.nonTaxable)} />}
            {totals && !totals.roundOff.isZero() && <Row k="Round off" v={formatINR(totals.roundOff)} />}
            <div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold">Invoice total</dt><dd className="font-display text-2xl font-semibold">{totals ? formatINR(totals.total) : "—"}</dd></div>
            {emiOn && schedule && <Row k="Financed (EMI)" v={formatINR(totals!.total.minus(D(emi.downPayment)))} />}
          </dl>
          <div className="space-y-3 border-t border-line p-5">
            {amend ? (
              <>
                <Field label="Reason for change" htmlFor="reason" error={err("reason")} required><Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer address corrected" /></Field>
                <Button className="w-full" variant="accent" disabled={pending} onClick={() => submit("amend")}>{pending ? "Saving…" : "Save new version"}</Button>
              </>
            ) : (
              <>
                {canIssue && <Button className="w-full" variant="accent" disabled={pending} onClick={() => submit("issue")}>{pending ? "Working…" : "Save & issue invoice"}</Button>}
                <Button className="w-full" variant="secondary" disabled={pending} onClick={() => submit("draft")}>Save as draft</Button>
                <p className="text-xs text-ink-3">Drafts have no invoice number. Issuing assigns the next number in sequence, marks the vehicle sold and posts the sale to the books.</p>
              </>
            )}
          </div>
        </Card>
      </aside>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><dt className="text-ink-2">{k}</dt><dd>{v}</dd></div>;
}

function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

function CustomerPicker({ value, onChange, disabled, error }: { value: EditorCustomer | null; onChange: (c: EditorCustomer) => void; disabled?: boolean; error?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<EditorCustomer[]>([]);
  const dq = useDebounced(q);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dq.trim()) return; // the list is hidden while the box is empty
    const ctl = new AbortController();
    fetch(`/api/lookup/customers?q=${encodeURIComponent(dq)}`, { signal: ctl.signal }).then((r) => r.json()).then((d) => setResults(Array.isArray(d) ? d : [])).catch(() => {});
    return () => ctl.abort();
  }, [dq]);
  if (value) {
    return (
      <div className={`flex items-center justify-between rounded-xl border p-3 ${error ? "border-bad" : "border-line"}`}>
        <div><p className="font-medium">{value.name}</p><p className="text-sm text-ink-2 num">{value.phone}{value.city ? ` · ${value.city}` : ""}</p></div>
        {!disabled && <Button type="button" variant="ghost" size="sm" onClick={() => { onChange(null as unknown as EditorCustomer); setQ(""); }}>Change</Button>}
      </div>
    );
  }
  return (
    <div ref={box} className="relative">
      <Field label="Customer" htmlFor="cust" error={error} required>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input id="cust" className="pl-9" value={q} placeholder="Search name or mobile…" role="combobox" aria-expanded={open} aria-controls="cust-list" autoComplete="off"
            onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} invalid={!!error} />
        </div>
      </Field>
      {open && q.trim() && (
        <ul id="cust-list" role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface shadow-lg">
          {results.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-surface-2" onMouseDown={() => onChange(c)}>
                <span className="font-medium">{c.name}</span> <span className="text-sm text-ink-2 num">{c.phone}{c.city ? ` · ${c.city}` : ""}</span>
              </button>
            </li>
          ))}
          <li><Link href={`/admin/customers/new?next=${encodeURIComponent("/admin/billing/new")}&${/^\d+$/.test(q) ? "phone" : "name"}=${encodeURIComponent(q)}`} className="flex items-center gap-2 px-3 py-2 text-sm text-brand hover:bg-surface-2"><UserPlus className="size-4" /> Add “{q}” as a new customer</Link></li>
        </ul>
      )}
    </div>
  );
}

function UnitPicker({ line, onPick, disabled, error }: { line: EditorLine; onPick: (u: Unit) => void; disabled?: boolean; error?: string }) {
  const [q, setQ] = useState("");
  const [units, setUnits] = useState<Unit[]>([]);
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q);
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    fetch(`/api/lookup/units?q=${encodeURIComponent(dq)}`, { signal: ctl.signal }).then((r) => r.json()).then((d) => setUnits(Array.isArray(d) ? d : [])).catch(() => {});
    return () => ctl.abort();
  }, [dq, open]);
  if (line.unitId) {
    return (
      <div className={`rounded-xl border p-3 ${error ? "border-bad" : "border-line"}`}>
        <div className="flex items-start justify-between gap-2">
          <div><p className="font-medium">{line.description}</p><p className="text-xs text-ink-2">{line.details}</p></div>
          {!disabled && <Button type="button" variant="ghost" size="sm" onClick={() => { onPick({ id: "", model: "", variant: null, color: "", chassisNo: "", motorNo: null, batteryNo: null, chargerNo: null, price: "", hsn: "8711", gstRate: "5", label: "", status: "" }); setOpen(true); }}>Change</Button>}
        </div>
      </div>
    );
  }
  return (
    <div className="relative">
      <Field label="Vehicle from stock" htmlFor="unit" error={error} required>
        <Input id="unit" value={q} placeholder="Search model, colour or chassis…" autoComplete="off" role="combobox" aria-expanded={open} aria-controls="unit-list"
          onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} invalid={!!error} />
      </Field>
      {open && (
        <ul id="unit-list" role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface shadow-lg">
          {units.length === 0 && <li className="px-3 py-2 text-sm text-ink-3">No matching vehicle in stock.</li>}
          {units.map((u) => (
            <li key={u.id} role="option" aria-selected={false}>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-surface-2" onMouseDown={() => onPick(u)}>
                <span className="font-medium">{u.model}{u.variant ? ` ${u.variant}` : ""}</span> <span className="text-sm text-ink-2">· {u.color} · <span className="font-mono">{u.chassisNo}</span>{u.status === "RESERVED" ? " · reserved" : ""}</span>
                <span className="float-right text-sm num">{formatINR(u.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
