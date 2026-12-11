"use client";

import { useState } from "react";
import { VehicleArt } from "@/components/vehicle-art";

export function ModelGallery({ name, kind, colors, photos, label }: { name: string; kind: string; colors: { name: string; hex: string }[]; photos: { url: string; alt?: string }[]; label: string }) {
  const [c, setC] = useState(0);
  const [p, setP] = useState(0);
  const color = colors[c] ?? { name: "", hex: "#0b4f3c" };
  return (
    <div>
      <div className="grain relative aspect-[4/3] overflow-hidden rounded-[32px] border border-line bg-surface-2">
        {photos.length ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photos[p].url} alt={photos[p].alt ?? name} className="h-full w-full object-cover" />
        ) : (
          <VehicleArt color={color.hex} kind={kind as never} className="h-full w-full p-10" title={`${name} — ${color.name}`} />
        )}
      </div>
      {photos.length > 1 && (
        <div className="mt-3 flex gap-2">
          {photos.map((ph, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={ph.url} onClick={() => setP(i)} className={`size-16 overflow-hidden rounded-lg border-2 ${i === p ? "border-brand" : "border-transparent"}`}><img src={ph.url} alt="" className="h-full w-full object-cover" /></button>
          ))}
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <span className="text-sm text-ink-2">{label}:</span>
        <div className="flex gap-2" role="radiogroup" aria-label={label}>
          {colors.map((col, i) => (
            <button key={col.name} role="radio" aria-checked={i === c} aria-label={col.name} title={col.name} onClick={() => setC(i)}
              className={`size-8 rounded-full border-2 ${i === c ? "border-ink" : "border-surface ring-1 ring-line"}`} style={{ background: col.hex }} />
          ))}
        </div>
        <span className="text-sm font-medium">{color.name}</span>
      </div>
    </div>
  );
}
