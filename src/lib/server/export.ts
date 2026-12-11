import "server-only";
import ExcelJS from "exceljs";
import { D, type MoneyInput } from "@/lib/core/money";

export type ExportCol = { key: string; label: string; kind?: "text" | "money" | "date" | "int"; width?: number };
export type ExportRow = Record<string, string | number | Date | null | undefined>;

/**
 * Spreadsheet formula injection (CSV/XLSX "DDE"): a cell that starts with = + - @ or a control char
 * can execute as a formula when opened. Prefix such text with an apostrophe so it stays text.
 */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

/** Money is exact in the app; Excel stores IEEE doubles. Two-decimal rupee values up to 10^12 round-trip exactly for display. */
export const moneyCell = (v: MoneyInput) => (v == null ? null : Number(D(v).toFixed(2)));

export async function buildWorkbook(sheets: { name: string; title?: string; columns: ExportCol[]; rows: ExportRow[]; totals?: ExportRow }[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Bohre Brothers EV";
  wb.created = new Date();
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name.slice(0, 31), { views: [{ state: "frozen", ySplit: sh.title ? 2 : 1 }] });
    let headerRow = 1;
    if (sh.title) {
      ws.addRow([sh.title]).font = { bold: true, size: 12 };
      headerRow = 2;
    }
    const hr = ws.addRow(sh.columns.map((c) => c.label));
    hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
    hr.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B4F3C" } }; });
    const add = (r: ExportRow) => ws.addRow(sh.columns.map((c) => {
      const v = r[c.key];
      if (v == null || v === "") return null;
      if (c.kind === "money") return moneyCell(v as MoneyInput);
      if (c.kind === "int") return Number(v);
      if (c.kind === "date") return v instanceof Date ? v : new Date(String(v));
      return safeCell(String(v));
    }));
    sh.rows.forEach(add);
    if (sh.totals) add(sh.totals).font = { bold: true };
    sh.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? (c.kind === "money" ? 14 : c.kind === "date" ? 12 : 18);
      if (c.kind === "money") col.numFmt = "#,##,##0.00";
      if (c.kind === "date") col.numFmt = "dd-mm-yyyy";
    });
    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: sh.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function fileResponse(buf: Buffer | Uint8Array, filename: string, type: "xlsx" | "pdf" | "json" | "csv") {
  const mime = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf", json: "application/json", csv: "text/csv; charset=utf-8" }[type];
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": mime, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
