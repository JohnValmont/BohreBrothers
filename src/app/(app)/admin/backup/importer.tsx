"use client";

import { useState, useTransition } from "react";
import { Button, Field, Select } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { importFile } from "./actions";

type Report = { total: number; ready: number; skipped: number; errors: { row: number; message: string }[]; imported?: number };

export function Importer({ types }: { types: { value: string; label: string; columns: readonly string[] }[] }) {
  const [type, setType] = useState(types[0]?.value ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const spec = types.find((t) => t.value === type);

  const send = (commit: boolean) => start(async () => {
    if (!file) return;
    const f = new FormData();
    f.set("type", type); f.set("file", file); if (commit) f.set("commit", "1");
    const r = await importFile(f);
    if (!r.ok) { toast(r.error, "bad"); return; }
    setReport(r.data ?? null);
    if (r.data?.imported) toast(`Imported ${r.data.imported} row${r.data.imported === 1 ? "" : "s"}`);
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        <Field label="What are you importing?" htmlFor="imp-type">
          <Select id="imp-type" value={type} onChange={(e) => { setType(e.target.value); setReport(null); }}>
            {types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Excel (.xlsx) or CSV file" htmlFor="imp-file" hint={spec ? `Columns: ${spec.columns.join(", ")}` : undefined}>
          <input id="imp-file" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-sm"
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a className="text-sm text-brand underline" href={`/api/import/template?type=${type}`}>Download template</a>
        <span className="flex-1" />
        <Button variant="secondary" disabled={!file || pending} onClick={() => send(false)}>{pending ? "Checking…" : "Check file"}</Button>
        <Button variant="accent" disabled={!file || pending || !report || report.errors.length > 0 || report.ready === 0 || !!report.imported} onClick={() => send(true)}>
          {report && !report.imported && report.ready ? `Import ${report.ready} row${report.ready === 1 ? "" : "s"}` : "Import"}
        </Button>
      </div>
      {report && (
        <div role="status" className="rounded-xl border border-line p-4 text-sm" data-testid="import-report">
          {report.imported ? <p className="font-medium text-good">Imported {report.imported} of {report.total} rows.{report.skipped ? ` ${report.skipped} duplicates were skipped.` : ""}</p>
            : <p><strong>{report.total}</strong> rows read · <strong>{report.ready}</strong> ready · <strong>{report.skipped}</strong> already present (will be skipped) · <strong className={report.errors.length ? "text-bad" : ""}>{report.errors.length}</strong> with problems</p>}
          {report.errors.length > 0 && (
            <>
              <p className="mt-2 text-ink-2">Nothing is imported until every row is valid. Fix these rows and check again:</p>
              <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
                {report.errors.map((e) => <li key={e.row}><span className="font-mono text-xs text-ink-3">Row {e.row}</span> · {e.message}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
