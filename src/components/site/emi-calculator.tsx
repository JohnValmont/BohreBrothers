"use client";

import { useMemo, useState } from "react";
import { buildSchedule, flatToEffectiveRate } from "@/lib/core/emi";
import { formatINR } from "@/lib/core/money";
import type { Dict } from "@/lib/i18n/dict";

const TENURES = [6, 9, 12, 18, 24, 36];

export function EmiCalculator({ t, models, defaultRate = "11.5" }: { t: Dict["emi"]; models: { name: string; price: string }[]; defaultRate?: string }) {
  const [price, setPrice] = useState(models[0]?.price ?? "100000");
  const [downPct, setDownPct] = useState(25);
  const [tenure, setTenure] = useState(12);
  const rate = defaultRate;
  const priceNum = Math.max(0, Math.round(Number(price) || 0));
  const down = Math.round((priceNum * downPct) / 100);
  const result = useMemo(() => {
    try {
      const principal = priceNum - down;
      if (principal <= 0) return null;
      const s = buildSchedule({ principal: String(principal), annualRate: rate, tenureMonths: tenure, method: "FLAT", firstDueDate: new Date(Date.UTC(2030, 0, 5)) });
      return { emi: s.emi, interest: s.totalInterest, total: s.totalPayable.plus(down), eff: flatToEffectiveRate(rate, tenure) };
    } catch {
      return null;
    }
  }, [priceNum, down, tenure, rate]);

  return (
    <div className="grid gap-6 rounded-3xl border border-line bg-surface p-5 sm:p-8 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-6">
        <div>
          <label htmlFor="emi-model" className="text-sm font-medium text-ink-2">{t.price}</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {models.map((m) => (
              <button key={m.name} type="button" onClick={() => setPrice(m.price)}
                className={`rounded-full border px-3 py-1.5 text-sm transition ${price === m.price ? "border-brand bg-brand text-brand-ink" : "border-line hover:border-ink-3"}`}>
                {m.name}
              </button>
            ))}
          </div>
          <input id="emi-model" inputMode="numeric" className="field-input num mt-3 text-lg font-semibold" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 8))} aria-describedby="emi-price-fmt" />
          <p id="emi-price-fmt" className="mt-1 text-xs text-ink-3">{formatINR(priceNum, { decimals: 0 })}</p>
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="emi-down" className="text-sm font-medium text-ink-2">{t.down}</label>
            <span className="num font-semibold">{formatINR(down, { decimals: 0 })} <span className="text-ink-3">({downPct}%)</span></span>
          </div>
          <input id="emi-down" type="range" min={10} max={70} step={5} value={downPct} onChange={(e) => setDownPct(Number(e.target.value))} className="mt-3 w-full accent-[var(--accent)]" />
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-ink-2">{t.tenure}</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {TENURES.map((n) => (
              <label key={n} className={`cursor-pointer rounded-lg border px-2 py-2 text-center text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${tenure === n ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line hover:border-ink-3"}`}>
                <input type="radio" name="tenure" value={n} checked={tenure === n} onChange={() => setTenure(n)} className="sr-only" />
                {n} <span className="text-xs">{t.months}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-ink-2">{t.rate}: <strong className="num">{rate}%</strong></p>
      </div>
      <div className="flex flex-col justify-between rounded-2xl bg-brand p-6 text-brand-ink" aria-live="polite">
        <div>
          <p className="text-sm opacity-80">{t.monthly}</p>
          <p className="num mt-1 font-display text-5xl font-semibold tracking-tight">{result ? formatINR(result.emi, { decimals: 0 }) : "—"}</p>
          <p className="mt-1 text-sm opacity-80">× {tenure} {t.months}</p>
        </div>
        {result && (
          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-white/20 pt-4 text-sm">
            <div><dt className="opacity-70">{t.totalInterest}</dt><dd className="num text-lg font-semibold">{formatINR(result.interest, { decimals: 0 })}</dd></div>
            <div><dt className="opacity-70">{t.totalPayable}</dt><dd className="num text-lg font-semibold">{formatINR(result.total, { decimals: 0 })}</dd></div>
            <div className="col-span-2"><dt className="opacity-70">{t.effective}</dt><dd className="num font-semibold">≈ {result.eff.toString()}% p.a.</dd></div>
          </dl>
        )}
        <p className="mt-4 text-xs opacity-70">{t.note}</p>
      </div>
    </div>
  );
}
