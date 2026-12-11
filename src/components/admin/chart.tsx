"use client";

import { useRef, useState } from "react";
import { Download, Table2, BarChart3 } from "lucide-react";
import { formatINR } from "@/lib/core/money";
import ChartPlot, { type Series } from "./chart-plot";

export type { Series };
type Row = Record<string, string | number>;

// Fixed categorical order (CSS vars switch light/dark). Colour follows the series, never its rank.
const COLORS = Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`);

const fmtMoney = (v: number | string) => formatINR(String(v), { decimals: 0 });

export function Chart({
  kind, data, series, xKey = "label", height = 260, money = true, stacked = false, title, colorOffset = 0,
}: { kind: "line" | "area" | "bar" | "pie"; data: Row[]; series: Series[]; xKey?: string; height?: number; money?: boolean; stacked?: boolean; title: string; colorOffset?: number }) {
  const [table, setTable] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const color = (i: number) => COLORS[(i + colorOffset) % COLORS.length];

  function exportCsv() {
    const head = [xKey, ...series.map((s) => s.label)];
    const rows = data.map((r) => [r[xKey], ...series.map((s) => r[s.key] ?? "")]);
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    download(new Blob([csv], { type: "text/csv" }), `${title}.csv`);
  }
  function exportPng() {
    const svg = ref.current?.querySelector("svg.bb-chart") as SVGSVGElement | null;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const cs = getComputedStyle(document.documentElement);
    let xml = new XMLSerializer().serializeToString(clone);
    xml = xml.replace(/var\((--[\w-]+)\)/g, (_, v) => cs.getPropertyValue(v).trim() || "#888");
    const { width, height: h } = svg.getBoundingClientRect();
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = width * 2; c.height = h * 2;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = cs.getPropertyValue("--surface").trim() || "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, width, h);
      c.toBlob((b) => b && download(b, `${title}.png`));
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  }

  const empty = !data.length || data.every((r) => series.every((s) => !Number(r[s.key])));

  return (
    <div>
      <div className="mb-2 flex justify-end gap-1 no-print">
        <button type="button" onClick={() => setTable((t) => !t)} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={table ? "Show chart" : "Show as table"} title={table ? "Chart view" : "Table view"}>
          {table ? <BarChart3 className="size-4" /> : <Table2 className="size-4" />}
        </button>
        <button type="button" onClick={exportCsv} className="rounded-md px-2 py-1 text-[11px] font-medium text-ink-3 hover:bg-surface-2 hover:text-ink" title="Download CSV">CSV</button>
        <button type="button" onClick={exportPng} disabled={table} className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-40" aria-label="Download PNG" title="Download PNG"><Download className="size-4" /></button>
      </div>
      {empty ? (
        <div className="grid place-items-center text-sm text-ink-3" style={{ height }}>No data for this period</div>
      ) : table ? (
        <div className="overflow-auto" style={{ maxHeight: height }}>
          <table className="w-full text-sm">
            <thead><tr><th className="py-1 text-left text-xs text-ink-3">{xKey === "label" ? "" : xKey}</th>{series.map((s) => <th key={s.key} className="py-1 text-right text-xs text-ink-3">{s.label}</th>)}</tr></thead>
            <tbody>{data.map((r, i) => <tr key={i} className="border-t border-line"><td className="py-1.5">{r[xKey]}</td>{series.map((s) => <td key={s.key} className="num py-1.5 text-right">{money ? fmtMoney(r[s.key] ?? 0) : r[s.key]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} style={{ height }} role="img" aria-label={`${title} chart`}>
          <ChartPlot kind={kind} data={data} series={series} xKey={xKey} money={money} stacked={stacked} color={color} />
        </div>
      )}
    </div>
  );
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[^\w.\- ]+/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
