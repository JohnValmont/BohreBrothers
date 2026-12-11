"use client";

/* Lightweight SVG charts (bar, stacked bar, line, area, donut) for the dashboard and Income & expenses.
   This replaced recharts: its ~480 KB bundle took about a second of main-thread time on a phone-speed CPU before
   a single chart appeared, which made the dashboard feel frozen. These charts render in a few milliseconds. */
import { useLayoutEffect, useRef, useState } from "react";
import { formatINR, formatINRCompact } from "@/lib/core/money";

export type Series = { key: string; label: string };
type Row = Record<string, string | number>;
type Kind = "line" | "area" | "bar" | "pie";

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const fmtMoney = (v: number) => formatINR(String(v), { decimals: 0 });

/** "Nice" axis bounds and step so ticks land on round numbers. */
export function niceScale(min: number, max: number, count = 4) {
  if (min === max) { max = min === 0 ? 1 : max + Math.abs(max) * 0.1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { lo, hi, ticks };
}

type Tip = { x: number; y: number; title: string; lines: { label: string; value: number; color: string }[] } | null;

export default function ChartPlot({ kind, data, series, xKey, money, stacked, color }: {
  kind: Kind; data: Row[]; series: Series[]; xKey: string; money: boolean; stacked: boolean; color: (i: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [h, setH] = useState(0);
  const [tip, setTip] = useState<Tip>(null);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { setW(Math.round(e.contentRect.width)); setH(Math.round(e.contentRect.height)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fmt = (v: number) => (money ? fmtMoney(v) : String(v));
  const fmtAxis = (v: number) => (money ? formatINRCompact(String(v)) : String(v));
  const legend = kind === "pie" ? null : series.length > 1 ? (
    <ul className="mb-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink-2">
      {series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color(i) }} aria-hidden />{s.label}</li>)}
    </ul>
  ) : null;

  let svg: React.ReactNode = null;
  if (w > 0 && h > 0) {
    if (kind === "pie") svg = pie();
    else svg = cartesian();
  }

  return (
    <div className="flex h-full flex-col">
      {legend}
      <div ref={box} className="relative min-h-0 flex-1" onMouseLeave={() => { setTip(null); setHover(null); }}>
        {svg}
        {tip && (
          <div className="pointer-events-none absolute z-10 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
            style={{ left: Math.min(Math.max(tip.x + 12, 0), Math.max(w - 180, 0)), top: Math.max(tip.y - 12, 0) }}>
            {tip.title && <p className="mb-1 font-semibold text-ink">{tip.title}</p>}
            {tip.lines.map((l) => (
              <p key={l.label} className="flex items-center gap-2 text-ink-2">
                <span className="size-2.5 rounded-sm" style={{ background: l.color }} aria-hidden />
                {l.label}: <span className="num font-semibold text-ink">{fmt(l.value)}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  function cartesian() {
    const left = money ? 64 : 36, right = 8, top = 6, bottom = 22;
    const pw = Math.max(w - left - right, 10), ph = Math.max(h - top - bottom, 10);
    const n = data.length;
    // Domain: stacked bars/areas add up per row; others take every value.
    const vals: number[] = [0];
    for (const r of data) {
      if (stacked) {
        let pos = 0, neg = 0;
        for (const s of series) { const v = num(r[s.key]); if (v >= 0) pos += v; else neg += v; }
        vals.push(pos, neg);
      } else for (const s of series) vals.push(num(r[s.key]));
    }
    const { lo, hi, ticks } = niceScale(Math.min(...vals), Math.max(...vals));
    const y = (v: number) => top + ph - ((v - lo) / (hi - lo)) * ph;
    const band = pw / Math.max(n, 1);
    const cx = (i: number) => left + band * i + band / 2;
    const px = (i: number) => (n <= 1 ? left + pw / 2 : left + (pw * i) / (n - 1)); // line/area points span the width
    const labelEvery = Math.max(1, Math.ceil((n * 56) / pw)); // keep x labels from colliding

    const showTip = (i: number, x: number) => {
      setHover(i);
      setTip({ x, y: top, title: String(data[i][xKey] ?? ""), lines: series.map((s, si) => ({ label: s.label, value: num(data[i][s.key]), color: color(si) })) });
    };

    const marks: React.ReactNode[] = [];
    if (kind === "bar") {
      const groupW = Math.min(band * 0.7, stacked ? 36 : 36 * series.length + 2 * (series.length - 1));
      data.forEach((r, i) => {
        if (stacked) {
          let pos = 0, neg = 0;
          series.forEach((s, si) => {
            const v = num(r[s.key]);
            if (!v) return;
            const from = v >= 0 ? pos : neg; const to = from + v;
            if (v >= 0) pos = to; else neg = to;
            const y0 = y(Math.max(from, to)), y1 = y(Math.min(from, to));
            marks.push(<rect key={`${i}-${s.key}`} x={cx(i) - groupW / 2} y={y0} width={groupW} height={Math.max(y1 - y0, 0)} fill={color(si)} stroke="var(--surface)" strokeWidth={1} />);
          });
        } else {
          const bw = (groupW - 2 * (series.length - 1)) / series.length;
          series.forEach((s, si) => {
            const v = num(r[s.key]);
            const yv = y(v), y0 = y(0);
            const x = cx(i) - groupW / 2 + si * (bw + 2);
            const top = Math.min(yv, y0), hgt = Math.abs(y0 - yv);
            const rr = Math.min(4, bw / 2, hgt);
            // Rounded on the data end only, square on the baseline.
            const d = v >= 0
              ? `M${x},${top + hgt}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + bw - rr}Q${x + bw},${top} ${x + bw},${top + rr}V${top + hgt}Z`
              : `M${x},${top}V${top + hgt - rr}Q${x},${top + hgt} ${x + rr},${top + hgt}H${x + bw - rr}Q${x + bw},${top + hgt} ${x + bw},${top + hgt - rr}V${top}Z`;
            marks.push(<path key={`${i}-${s.key}`} d={d} fill={color(si)} opacity={hover === null || hover === i ? 1 : 0.55} />);
          });
        }
      });
    } else {
      // line / area
      let base = data.map(() => 0);
      series.forEach((s, si) => {
        const tops = data.map((r, i) => (stacked ? base[i] : 0) + num(r[s.key]));
        const pts = tops.map((v, i) => `${px(i)},${y(v)}`);
        if (kind === "area") {
          const bottoms = (stacked ? base : data.map(() => 0)).map((v, i) => `${px(i)},${y(v)}`).reverse();
          marks.push(<path key={`a-${s.key}`} d={`M${pts.join("L")}L${bottoms.join("L")}Z`} fill={color(si)} fillOpacity={0.15} />);
        }
        marks.push(<path key={`l-${s.key}`} d={`M${pts.join("L")}`} fill="none" stroke={color(si)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />);
        if (kind === "line" && n <= 24) tops.forEach((v, i) => marks.push(<circle key={`p-${s.key}-${i}`} cx={px(i)} cy={y(v)} r={hover === i ? 5 : 3} fill={color(si)} stroke="var(--surface)" strokeWidth={2} />));
        if (stacked) base = tops;
      });
    }

    const xAt = kind === "bar" ? cx : px;
    return (
      <svg width={w} height={h} className="bb-chart block overflow-visible" role="presentation"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          if (mx < left || mx > left + pw || !n) { setTip(null); setHover(null); return; }
          const i = kind === "bar" ? Math.min(n - 1, Math.floor((mx - left) / band)) : Math.round(((mx - left) / pw) * (n - 1));
          showTip(Math.max(0, i), mx);
        }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={left + pw} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--ink-3)">{fmtAxis(t)}</text>
          </g>
        ))}
        {lo < 0 && <line x1={left} x2={left + pw} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" strokeWidth={1} />}
        {hover !== null && kind !== "bar" && <line x1={xAt(hover)} x2={xAt(hover)} y1={top} y2={top + ph} stroke="var(--ink-3)" strokeDasharray="3 3" />}
        {hover !== null && kind === "bar" && <rect x={left + band * hover} y={top} width={band} height={ph} fill="var(--surface-2)" />}
        {marks}
        {data.map((r, i) => (i % labelEvery === 0 ? (
          <text key={i} x={xAt(i)} y={h - 6} textAnchor="middle" fontSize={11} fill="var(--ink-3)">{String(r[xKey] ?? "")}</text>
        ) : null))}
      </svg>
    );
  }

  function pie() {
    const key = series[0].key;
    const vals = data.map((r) => Math.max(0, num(r[key])));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const legendW = Math.min(w * 0.45, 200);
    const r = Math.max(Math.min((w - legendW) / 2, h / 2) - 6, 10), r0 = r * 0.58;
    const cxp = (w - legendW) / 2, cyp = h / 2;
    let a = -Math.PI / 2;
    const arcs = vals.map((v, i) => {
      const a0 = a, a1 = a + (v / total) * Math.PI * 2; a = a1;
      if (!v) return null;
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad: number, ang: number) => `${cxp + rad * Math.cos(ang)},${cyp + rad * Math.sin(ang)}`;
      const full = v / total > 0.9999;
      const d = full
        ? `M${p(r, 0)}A${r},${r} 0 1 1 ${p(r, Math.PI)}A${r},${r} 0 1 1 ${p(r, 0)}M${p(r0, 0)}A${r0},${r0} 0 1 0 ${p(r0, Math.PI)}A${r0},${r0} 0 1 0 ${p(r0, 0)}Z`
        : `M${p(r, a0)}A${r},${r} 0 ${big} 1 ${p(r, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
      return (
        <path key={i} d={d} fill={color(i)} stroke="var(--surface)" strokeWidth={2} fillRule="evenodd" opacity={hover === null || hover === i ? 1 : 0.55}
          onMouseMove={(e) => {
            const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
            setHover(i);
            setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top, title: "", lines: [{ label: String(data[i][xKey] ?? ""), value: num(data[i][key]), color: color(i) }] });
          }} />
      );
    });
    return (
      <div className="flex h-full items-center">
        <svg width={w - legendW} height={h} className="bb-chart block" role="presentation">{arcs}</svg>
        <ul className="space-y-1 text-xs" style={{ width: legendW }}>
          {data.map((row, i) => (
            <li key={i} className="flex items-center gap-2 text-ink-2">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: color(i) }} aria-hidden />
              <span className="truncate">{String(row[xKey] ?? "")}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
}
