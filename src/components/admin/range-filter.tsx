"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const PRESETS = [["month", "This month"], ["3m", "3 months"], ["12m", "12 months"], ["fy", "This FY"]] as const;

export function RangeFilter({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const preset = sp.get("preset") ?? (sp.get("from") ? "custom" : "12m");
  const go = (q: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    ["preset", "from", "to", "page"].forEach((k) => next.delete(k));
    Object.entries(q).forEach(([k, v]) => next.set(k, v));
    router.push(`${path}?${next}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 no-print">
      <div className="flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Date range">
        {PRESETS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => go({ preset: k })} aria-pressed={preset === k}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${preset === k ? "bg-brand text-brand-ink" : "text-ink-2 hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go({ preset: "custom", from: String(f.get("from")), to: String(f.get("to")) }); }}>
        <label className="sr-only" htmlFor="rf-from">From</label>
        <input id="rf-from" name="from" type="date" defaultValue={from} className="field-input h-8 w-auto py-1 text-xs" />
        <span className="text-ink-3">–</span>
        <label className="sr-only" htmlFor="rf-to">To</label>
        <input id="rf-to" name="to" type="date" defaultValue={to} className="field-input h-8 w-auto py-1 text-xs" />
        <button className="h-8 rounded-lg border border-line px-3 text-xs font-medium hover:bg-surface-2">Apply</button>
      </form>
    </div>
  );
}
