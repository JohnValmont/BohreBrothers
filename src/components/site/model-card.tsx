"use client";

import Link from "next/link";
import { useState } from "react";
import { VehicleArt } from "@/components/vehicle-art";
import { formatINR } from "@/lib/core/money";
import type { Dict } from "@/lib/i18n/dict";

export type CardModel = {
  slug: string; name: string; brand: string; category: string; tagline: string; price: string;
  rangeKm: number; topSpeedKmph: number; batteryKwh: string; chargeHours: string; registrationRequired: boolean;
  colors: { name: string; hex: string }[]; photo?: string | null;
};

export function ModelCard({ m, t, lang }: { m: CardModel; t: Dict["catalogue"]; lang: string }) {
  const [c, setC] = useState(0);
  const color = m.colors[c] ?? { name: "", hex: "#0b4f3c" };
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-surface transition hover:-translate-y-0.5 hover:shadow-[0_20px_40px_-24px_rgba(0,0,0,.35)]">
      <div className="relative aspect-[16/10] bg-surface-2 grain">
        {!m.registrationRequired && <span className="absolute left-4 top-4 rounded-full bg-charge px-2.5 py-1 text-[11px] font-semibold text-ink">{t.noReg}</span>}
        {m.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.photo} alt={m.name} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <VehicleArt color={color.hex} kind={m.category as never} className="h-full w-full p-6 transition group-hover:scale-[1.02]" title={`${m.name} in ${color.name}`} />
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-ink-3">{m.brand}</p>
            <h3 className="font-display text-xl font-semibold">{m.name}</h3>
          </div>
          <div className="text-right">
            <p className="num font-display text-lg font-semibold">{formatINR(m.price, { decimals: 0 })}</p>
            <p className="text-[11px] text-ink-3">{t.from}</p>
          </div>
        </div>
        <p className="mt-2 text-sm text-ink-2">{m.tagline}</p>
        <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-center">
          <div><dt className="text-[11px] text-ink-3">{t.range}</dt><dd className="num font-semibold">{m.rangeKm} km</dd></div>
          <div><dt className="text-[11px] text-ink-3">{t.top}</dt><dd className="num font-semibold">{m.topSpeedKmph} km/h</dd></div>
          <div><dt className="text-[11px] text-ink-3">{t.battery}</dt><dd className="num font-semibold">{m.batteryKwh} kWh</dd></div>
        </dl>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label={t.colours}>
            {m.colors.map((col, i) => (
              <button key={col.name} type="button" role="radio" aria-checked={i === c} aria-label={col.name} title={col.name} onClick={() => setC(i)}
                className={`size-6 rounded-full border-2 transition ${i === c ? "border-ink scale-110" : "border-surface ring-1 ring-line"}`} style={{ background: col.hex }} />
            ))}
          </div>
          <Link href={`/${lang}/models/${m.slug}`} className="text-sm font-semibold text-brand underline-offset-4 hover:underline">{t.details} →</Link>
        </div>
      </div>
    </article>
  );
}
