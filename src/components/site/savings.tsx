"use client";

import { useState } from "react";
import { D, formatINR } from "@/lib/core/money";
import type { Dict } from "@/lib/i18n/dict";

// Transparent assumptions; shown to the visitor under the chart.
const PETROL_PER_L = 105, KM_PER_L = 45, RS_PER_KWH = 8, KWH_PER_KM = 3 / 110;

export function Savings({ t }: { t: Dict["savings"] }) {
  const [km, setKm] = useState(30);
  const petrol = D(km).times(30).div(KM_PER_L).times(PETROL_PER_L);
  const ev = D(km).times(30).times(KWH_PER_KM).times(RS_PER_KWH);
  const max = petrol.toNumber() || 1;
  return (
    <div className="rounded-3xl border border-line bg-surface p-5 sm:p-8">
      <div className="flex items-baseline justify-between">
        <label htmlFor="km" className="text-sm font-medium text-ink-2">{t.daily}</label>
        <span className="num font-display text-2xl font-semibold">{km} km</span>
      </div>
      <input id="km" type="range" min={5} max={120} step={5} value={km} onChange={(e) => setKm(Number(e.target.value))} className="mt-3 w-full accent-[var(--accent)]" />
      <div className="mt-8 space-y-5">
        {[{ label: t.petrol, v: petrol, cls: "bg-ink-3" }, { label: t.ev, v: ev, cls: "bg-brand" }].map((r) => (
          <div key={r.label}>
            <div className="mb-1.5 flex justify-between text-sm"><span>{r.label}</span><span className="num font-semibold">{formatINR(r.v, { decimals: 0 })} <span className="font-normal text-ink-3">{t.perMonth}</span></span></div>
            <div className="h-4 rounded-full bg-surface-2"><div className={`h-4 rounded-full ${r.cls} transition-[width] duration-500`} style={{ width: `${Math.max(2, (r.v.toNumber() / max) * 100)}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="mt-8 flex items-end justify-between rounded-2xl bg-charge/30 p-5 dark:bg-charge/10">
        <span className="text-sm font-medium">{t.perYear}</span>
        <span className="num font-display text-4xl font-semibold text-brand">{formatINR(petrol.minus(ev).times(12), { decimals: 0 })}</span>
      </div>
      <p className="mt-4 text-xs text-ink-3">{t.assumptions}</p>
    </div>
  );
}
