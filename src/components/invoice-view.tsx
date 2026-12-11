import { formatINR } from "@/lib/core/money";
import type { InvoiceDoc } from "@/lib/invoice-doc";
import type { TemplateConfig } from "@/lib/invoice-template";

const m = (v: string) => formatINR(v, { symbol: false });

/** HTML rendering of a bill. Mirrors the PDF layout; used on screen and as the live template preview. */
export function InvoiceView({ doc, t }: { doc: InvoiceDoc; t: TemplateConfig }) {
  const bold = t.layout === "bold";
  const minimal = t.layout === "minimal";
  const font = t.font === "NotoSans" ? "'Noto Sans', 'Instrument Sans Variable', sans-serif" : "Inter, 'Instrument Sans Variable', sans-serif";
  const taxLines = doc.lines.filter((l) => !["INSURANCE", "REGISTRATION"].includes(l.kind));
  const passLines = doc.lines.filter((l) => ["INSURANCE", "REGISTRATION"].includes(l.kind));
  return (
    <div className="relative mx-auto w-full max-w-[820px] overflow-hidden rounded-md bg-white text-[12px] leading-snug text-[#1b1f1d] shadow-sm ring-1 ring-black/5" style={{ fontFamily: font }}>
      {doc.status !== "ISSUED" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
          <span className="rotate-[-24deg] text-[88px] font-black tracking-widest opacity-[0.07]" style={{ color: doc.status === "CANCELLED" ? "#b42318" : t.primary }}>{doc.status}</span>
        </div>
      )}
      <header className={bold ? "px-8 py-6 text-white" : "px-8 pt-7"} style={bold ? { background: t.primary } : undefined}>
        <div className="flex items-start justify-between gap-6">
          <div className="flex items-start gap-3">
            {t.show.logo && (t.logoDataUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={t.logoDataUrl} alt="" className="h-12 w-auto object-contain" />
              : <span className="grid size-12 place-items-center rounded-lg text-sm font-bold" style={{ background: bold ? "#ffffff22" : t.primary, color: "#fff" }}>BB</span>)}
            <div>
              <p className="text-[16px] font-bold">{doc.agency.legalName}</p>
              {doc.agency.addressLines.map((l) => <p key={l} className={bold ? "opacity-85" : "text-[#5b625f]"}>{l}</p>)}
              <p className={bold ? "opacity-85" : "text-[#5b625f]"}>Ph: +91 {doc.agency.phone}{doc.agency.email ? ` · ${doc.agency.email}` : ""}</p>
              <p className="mt-0.5 font-semibold">GSTIN: {doc.agency.gstin}{doc.agency.pan ? ` · PAN: ${doc.agency.pan}` : ""}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[18px] font-extrabold tracking-wide" style={{ color: bold ? "#fff" : t.primary }}>{t.title}</p>
            <p className="mt-1"><span className={bold ? "opacity-80" : "text-[#5b625f]"}>No.</span> <span className="font-mono font-semibold">{doc.number}</span></p>
            <p><span className={bold ? "opacity-80" : "text-[#5b625f]"}>Date</span> {doc.date}</p>
            {doc.version > 1 && <p className="text-[10px] opacity-70">Revision {doc.version}</p>}
            <p className="text-[10px] opacity-70">Original for recipient</p>
          </div>
        </div>
      </header>
      {!bold && !minimal && <div className="mx-8 mt-4 h-1 rounded" style={{ background: `linear-gradient(90deg, ${t.primary}, ${t.accent})` }} />}

      <section className="grid grid-cols-2 gap-6 px-8 pt-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: t.accent }}>Bill to</p>
          <p className="mt-1 text-[14px] font-semibold">{doc.billTo.name}</p>
          <p className="text-[#5b625f]">{doc.billTo.address || "—"}</p>
          <p className="text-[#5b625f]">Mobile: {doc.billTo.phone}</p>
          {t.show.customerGstin && doc.billTo.gstin && <p className="font-semibold">GSTIN: {doc.billTo.gstin}</p>}
        </div>
        <div className="text-right text-[#5b625f]">
          <p>Place of supply: <span className="font-semibold text-[#1b1f1d]">{doc.placeOfSupply}</span></p>
          <p>Tax type: {doc.interState ? "IGST (inter-state)" : "CGST + SGST (intra-state)"}</p>
          <p>Payment: <span className="font-semibold text-[#1b1f1d]">{doc.paymentMode}</span></p>
          <p>Prices {doc.pricesIncludeGst ? "include" : "exclude"} GST</p>
        </div>
      </section>

      <section className="px-8 pt-5">
        <table className="w-full border-collapse">
          <thead>
            <tr className={minimal ? "border-y border-[#1b1f1d]" : "text-white"} style={minimal ? undefined : { background: t.primary }}>
              <th className="px-2 py-2 text-left font-semibold">#</th>
              <th className="px-2 py-2 text-left font-semibold">Description</th>
              {t.show.hsn && <th className="px-2 py-2 text-left font-semibold">HSN</th>}
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Rate</th>
              {t.show.discount && <th className="px-2 py-2 text-right font-semibold">Disc.</th>}
              <th className="px-2 py-2 text-right font-semibold">Taxable</th>
              <th className="px-2 py-2 text-right font-semibold">GST</th>
              <th className="px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {taxLines.map((l, i) => (
              <tr key={i} className="border-b border-[#e5e2da] align-top">
                <td className="px-2 py-2">{i + 1}</td>
                <td className="px-2 py-2"><p className="font-semibold">{l.description}</p>{t.show.vehicleDetails && l.details && <p className="mt-0.5 text-[10.5px] text-[#5b625f]">{l.details}</p>}</td>
                {t.show.hsn && <td className="px-2 py-2 font-mono text-[11px]">{l.hsn ?? ""}</td>}
                <td className="px-2 py-2 text-right tabular-nums">{Number(l.qty)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{m(l.rate)}</td>
                {t.show.discount && <td className="px-2 py-2 text-right tabular-nums">{Number(l.discount) ? m(l.discount) : "—"}</td>}
                <td className="px-2 py-2 text-right tabular-nums">{m(l.taxable)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{Number(l.gstRate)}%</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums">{m(l.total)}</td>
              </tr>
            ))}
            {passLines.length > 0 && (
              <tr><td colSpan={9} className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-[#5b625f]">Collected on behalf of insurer / RTO (not taxable)</td></tr>
            )}
            {passLines.map((l, i) => (
              <tr key={`p${i}`} className="border-b border-[#e5e2da]">
                <td className="px-2 py-2">{taxLines.length + i + 1}</td>
                <td className="px-2 py-2" colSpan={(t.show.hsn ? 1 : 0) + (t.show.discount ? 1 : 0) + 5}>{l.description}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums">{m(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid grid-cols-[1.25fr_1fr] gap-6 px-8 pt-4">
        <div>
          {t.show.gstSummary && doc.gstSummary.length > 0 && (
            <table className="w-full text-[10.5px]">
              <thead><tr className="border-b border-[#1b1f1d]/30 text-[#5b625f]"><th className="py-1 text-left">HSN</th><th className="py-1 text-right">Rate</th><th className="py-1 text-right">Taxable</th>{doc.interState ? <th className="py-1 text-right">IGST</th> : <><th className="py-1 text-right">CGST</th><th className="py-1 text-right">SGST</th></>}</tr></thead>
              <tbody>{doc.gstSummary.map((g, i) => <tr key={i}><td className="py-0.5 font-mono">{g.hsn}</td><td className="py-0.5 text-right">{Number(g.rate)}%</td><td className="py-0.5 text-right tabular-nums">{m(g.taxable)}</td>{doc.interState ? <td className="py-0.5 text-right tabular-nums">{m(g.igst)}</td> : <><td className="py-0.5 text-right tabular-nums">{m(g.cgst)}</td><td className="py-0.5 text-right tabular-nums">{m(g.sgst)}</td></>}</tr>)}</tbody>
            </table>
          )}
          {t.show.amountInWords && <p className="mt-3"><span className="text-[#5b625f]">Amount in words:</span> <span className="font-semibold">{doc.amountInWords}</span></p>}
          {doc.emi && <p className="mt-2 rounded border border-[#e5e2da] p-2 text-[11px]">In-house EMI: down payment ₹{m(doc.emi.downPayment)}, {doc.emi.tenure} instalments of ₹{m(doc.emi.emi)} at {doc.emi.rate}% p.a. ({doc.emi.method}), first due {doc.emi.firstDue}. Schedule attached separately.</p>}
        </div>
        <table className="w-full self-start">
          <tbody className="tabular-nums">
            <tr><td className="py-0.5 text-[#5b625f]">Taxable value</td><td className="py-0.5 text-right">{m(doc.totals.subtotal)}</td></tr>
            {doc.interState ? <tr><td className="py-0.5 text-[#5b625f]">IGST</td><td className="py-0.5 text-right">{m(doc.totals.igst)}</td></tr> : <>
              <tr><td className="py-0.5 text-[#5b625f]">CGST</td><td className="py-0.5 text-right">{m(doc.totals.cgst)}</td></tr>
              <tr><td className="py-0.5 text-[#5b625f]">SGST</td><td className="py-0.5 text-right">{m(doc.totals.sgst)}</td></tr></>}
            {Number(doc.totals.nonTaxable) > 0 && <tr><td className="py-0.5 text-[#5b625f]">Insurance & registration</td><td className="py-0.5 text-right">{m(doc.totals.nonTaxable)}</td></tr>}
            {Number(doc.totals.roundOff) !== 0 && <tr><td className="py-0.5 text-[#5b625f]">Round off</td><td className="py-0.5 text-right">{m(doc.totals.roundOff)}</td></tr>}
            <tr className="text-[15px] font-extrabold" style={{ color: t.primary }}><td className="border-t-2 pt-1.5" style={{ borderColor: t.primary }}>Total</td><td className="border-t-2 pt-1.5 text-right" style={{ borderColor: t.primary }}>₹{m(doc.totals.total)}</td></tr>
            <tr><td className="py-0.5 text-[#5b625f]">Received</td><td className="py-0.5 text-right">{m(doc.totals.amountPaid)}</td></tr>
            <tr className="font-semibold"><td className="py-0.5">{doc.emi ? "Financed (EMI)" : "Balance due"}</td><td className="py-0.5 text-right">{m(doc.totals.balance)}</td></tr>
          </tbody>
        </table>
      </section>

      <section className="grid grid-cols-[1.25fr_1fr] gap-6 px-8 pb-6 pt-5">
        <div className="space-y-2 text-[10.5px] text-[#4a504d]">
          {(t.show.bankDetails || t.show.upi) && (
            <p><span className="font-semibold text-[#1b1f1d]">Pay to:</span>{t.show.bankDetails && doc.agency.bankName && ` ${doc.agency.bankName} · A/c ${doc.agency.bankAccount} · IFSC ${doc.agency.bankIfsc}`}{t.show.upi && doc.agency.upiId && ` · UPI ${doc.agency.upiId}`}</p>
          )}
          {t.show.warranty && t.warrantyText && <p><span className="font-semibold text-[#1b1f1d]">Warranty:</span> {t.warrantyText}</p>}
          {t.terms.length > 0 && (
            <div><p className="font-semibold text-[#1b1f1d]">Terms & conditions</p><ol className="ml-4 list-decimal">{t.terms.map((x, i) => <li key={i}>{x}</li>)}</ol></div>
          )}
          {doc.notes && <p><span className="font-semibold text-[#1b1f1d]">Note:</span> {doc.notes}</p>}
        </div>
        {t.show.signature && (
          <div className="flex flex-col items-end justify-end text-right">
            <p className="font-semibold">{t.signatureLabel}</p>
            <div className="my-3 grid size-20 place-items-center rounded-full border-2 border-dashed text-[9px] font-bold uppercase leading-tight opacity-60" style={{ borderColor: t.primary, color: t.primary }}>Stamp</div>
            <p className="border-t border-[#1b1f1d]/40 pt-1 text-[11px]">{t.stampText}</p>
            <p className="mt-2 text-[10px] text-[#5b625f]">Customer signature: ____________________</p>
          </div>
        )}
      </section>
      {t.footerNote && <footer className="px-8 py-3 text-center text-[10.5px] text-white" style={{ background: t.primary }}>{t.footerNote}</footer>}
      {doc.status === "CANCELLED" && doc.cancelReason && <p className="px-8 py-2 text-center text-[11px] font-semibold text-[#b42318]">Cancelled: {doc.cancelReason}</p>}
    </div>
  );
}
