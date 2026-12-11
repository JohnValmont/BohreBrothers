"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IndianRupee, MessageCircle, Lock } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { Modal } from "@/components/admin/modal";
import { useToast } from "@/components/admin/toast";
import { formatINR } from "@/lib/core/money";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL } from "@/lib/validation";
import { foreclose, payEmi, quoteForeclosure } from "../actions";

const MODES = PAYMENT_MODES.filter((m) => m !== "IN_HOUSE_EMI" && m !== "FINANCE");

export function EmiActions({ planId, phone, name, suggested, canPay, canForeclose, nextDue }: { planId: string; phone: string; name: string; suggested: string; canPay: boolean; canForeclose: boolean; nextDue: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [dlg, setDlg] = useState<null | "pay" | "fc">(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [fc, setFc] = useState({ paidOn: today, chargePct: "2", mode: "UPI", reference: "" });
  const [quote, setQuote] = useState<null | { dueNow: string; futurePrincipal: string; charge: string; interestWaived: string; total: string }>(null);
  const strings = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]));

  function getQuote() {
    start(async () => {
      const r = await quoteForeclosure(planId, fc.paidOn, fc.chargePct);
      if (r.ok && r.data) setQuote(r.data); else if (!r.ok) toast(r.error, "bad");
    });
  }

  const msg = `Namaste ${name}, your next EMI of ${formatINR(suggested)}${nextDue ? ` is due on ${nextDue}` : ""}. Please pay by UPI or at the showroom. — Bohre Brothers EV`;
  return (
    <Card>
      <CardHeader title="Collect" />
      <div className="grid gap-2 p-5">
        {canPay && <Button variant="accent" onClick={() => setDlg("pay")}><IndianRupee className="size-4" /> Record EMI payment</Button>}
        <a className="inline-flex items-center justify-center gap-2 rounded-xl border border-line px-4 py-2 text-sm hover:bg-surface-2" target="_blank" rel="noreferrer" href={`https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`}><MessageCircle className="size-4" /> WhatsApp reminder</a>
        {canForeclose && <Button variant="ghost" onClick={() => { setDlg("fc"); setQuote(null); }}><Lock className="size-4" /> Foreclose loan</Button>}
        <p className="text-xs text-ink-3">Payments settle the oldest instalment first: late fee, then interest, then principal. Extra money is carried to the next instalments as an advance.</p>
      </div>

      <Modal open={dlg === "pay"} onClose={() => setDlg(null)} title="Record EMI payment">
        <form className="grid gap-4 sm:grid-cols-2" action={(f) => start(async () => {
          const r = await payEmi(planId, strings(f));
          if (r.ok) { toast(r.data?.closed ? "Final instalment received — plan closed" : "EMI payment recorded"); setDlg(null); setErrors({}); router.refresh(); if (r.data) window.open(`/api/payments/${r.data.paymentId}/receipt`, "_blank"); }
          else { setErrors(r.fields ?? {}); toast(r.error, "bad"); }
        })}>
          <Field label="Amount ₹" htmlFor="ea" error={errors.amount}><Input id="ea" name="amount" defaultValue={suggested} inputMode="decimal" /></Field>
          <Field label="Date" htmlFor="ed" error={errors.paidOn}><Input id="ed" name="paidOn" type="date" defaultValue={today} max={today} /></Field>
          <Field label="Mode" htmlFor="em"><Select id="em" name="mode" defaultValue="UPI">{MODES.map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}</Select></Field>
          <Field label="Reference (UTR / cheque)" htmlFor="er"><Input id="er" name="reference" /></Field>
          <div className="sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDlg(null)}>Close</Button><Button disabled={pending} variant="accent">{pending ? "Saving…" : "Save & print receipt"}</Button></div>
        </form>
      </Modal>

      <Modal open={dlg === "fc"} onClose={() => setDlg(null)} title="Foreclose (pre-close) this loan">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Settlement date" htmlFor="fd"><Input id="fd" type="date" value={fc.paidOn} max={today} onChange={(e) => { setFc({ ...fc, paidOn: e.target.value }); setQuote(null); }} /></Field>
          <Field label="Foreclosure charge % (on future principal)" htmlFor="fp"><Input id="fp" value={fc.chargePct} inputMode="decimal" onChange={(e) => { setFc({ ...fc, chargePct: e.target.value }); setQuote(null); }} /></Field>
          {!quote ? (
            <div className="sm:col-span-2 flex justify-end"><Button type="button" variant="secondary" disabled={pending} onClick={getQuote}>Get settlement amount</Button></div>
          ) : (
            <>
              <dl className="sm:col-span-2 space-y-1 rounded-xl bg-surface-2 p-4 text-sm num">
                <div className="flex justify-between"><dt>Due now (incl. late fees)</dt><dd>{formatINR(quote.dueNow)}</dd></div>
                <div className="flex justify-between"><dt>Future principal</dt><dd>{formatINR(quote.futurePrincipal)}</dd></div>
                <div className="flex justify-between"><dt>Foreclosure charge</dt><dd>{formatINR(quote.charge)}</dd></div>
                <div className="flex justify-between text-good"><dt>Future interest waived</dt><dd>− {formatINR(quote.interestWaived)}</dd></div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Customer pays</dt><dd>{formatINR(quote.total)}</dd></div>
              </dl>
              <Field label="Mode" htmlFor="fm"><Select id="fm" value={fc.mode} onChange={(e) => setFc({ ...fc, mode: e.target.value })}>{MODES.map((m) => <option key={m} value={m}>{PAYMENT_MODE_LABEL[m]}</option>)}</Select></Field>
              <Field label="Reference" htmlFor="fr"><Input id="fr" value={fc.reference} onChange={(e) => setFc({ ...fc, reference: e.target.value })} /></Field>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setDlg(null)}>Close</Button>
                <Button type="button" variant="accent" disabled={pending} onClick={() => confirm(`Collect ${formatINR(quote.total)} and close this loan?`) && start(async () => {
                  const r = await foreclose(planId, fc);
                  if (r.ok) { toast("Loan foreclosed"); setDlg(null); router.refresh(); if (r.data) window.open(`/api/payments/${r.data.paymentId}/receipt`, "_blank"); } else toast(r.error, "bad");
                })}>Collect & close loan</Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </Card>
  );
}
