import "server-only";
import { ZodError } from "zod";
import { db } from "./db";
import { audit } from "./audit";
import { blindIndex, encryptString, sha256 } from "./crypto";
import { customerSchema, unitSchema, transactionSchema, PAYMENT_MODES } from "@/lib/validation";
import { dateOnly } from "@/lib/core/dates";
import { INDIAN_STATES } from "@/lib/core/gst";

export const IMPORT_TYPES = {
  customers: { label: "Customers", perm: "customers.edit", columns: ["name", "phone", "email", "address", "city", "state", "pincode", "aadhaar", "pan", "gstin", "notes"], example: ["Ramesh Kumar", "9876543210", "", "12 MG Road", "Gwalior", "Madhya Pradesh", "474001", "", "", "", "Walk-in"] },
  inventory: { label: "Vehicles (stock)", perm: "inventory.edit", columns: ["model", "variant", "colour", "chassis_no", "motor_no", "battery_no", "charger_no", "cost", "purchase_date", "supplier", "notes"], example: ["Volta City", "Standard", "Matte Grey", "MD9BBVOT170009999", "BLDC1500-009999", "LFP250-009999", "CHG-009999", "74800", "2026-12-01", "", ""] },
  transactions: { label: "Income & expenses", perm: "finance.edit", columns: ["date", "type", "category", "amount", "mode", "party", "reference", "notes"], example: ["2026-12-01", "expense", "Electricity", "8450.00", "UPI", "MPMKVVCL", "Bill 1234", "Showroom bill"] },
} as const;
export type ImportType = keyof typeof IMPORT_TYPES;

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<string, string> = {
  mobile: "phone", phoneno: "phone", mobileno: "phone", customername: "name", fullname: "name", addressline: "address", pin: "pincode", pincode: "pincode",
  aadhaarno: "aadhaar", aadhar: "aadhaar", panno: "pan", color: "colour", chassis: "chassisno", chassisnumber: "chassisno", vin: "chassisno",
  motor: "motorno", motornumber: "motorno", battery: "batteryno", batterynumber: "batteryno", charger: "chargerno", purchaseprice: "cost", landedcost: "cost",
  purchasedate: "purchasedate", purchased: "purchasedate", paymentmode: "mode", head: "category", value: "amount",
};
const key = (h: string) => { const n = norm(h); return ALIASES[n] ?? n; };

export class ImportFileError extends Error {}

/** Reads .xlsx or .csv into header-keyed rows. Keys are normalised (lowercase, alphanumerics only). */
export async function readSheet(buf: Buffer, filename: string): Promise<Record<string, string>[]> {
  if (buf.length > MAX_IMPORT_BYTES) throw new ImportFileError("File is larger than 5 MB.");
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  let table: string[][];
  if (/\.xlsx$/i.test(filename)) {
    if (!isZip) throw new ImportFileError("That file is not a real .xlsx workbook.");
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new ImportFileError("The workbook has no sheets.");
    table = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map(cellText);
      table.push(vals);
    });
  } else if (/\.csv$/i.test(filename)) {
    if (buf.includes(0)) throw new ImportFileError("That file is not a text CSV.");
    table = parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  } else throw new ImportFileError("Upload a .xlsx or .csv file.");
  const [header, ...body] = table.filter((r) => r.some((c) => c.trim() !== ""));
  if (!header) throw new ImportFileError("The file is empty.");
  if (body.length > MAX_IMPORT_ROWS) throw new ImportFileError(`At most ${MAX_IMPORT_ROWS} rows per file.`);
  const keys = header.map(key);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((t) => t.text).join("");
    if (o.text != null) return String(o.text);
    if (o.result != null) return cellText(o.result);
    return "";
  }
  return String(v);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Accepts 2026-12-01, 01-12-2026, 01/12/2026 (Indian day-first). */
export function normaliseDate(s: string): string {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return t;
}
const money = (s: string) => s.replace(/[₹,\s]/g, "");

type RowError = { row: number; message: string };
type Prepared = { row: number; apply: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<unknown>; label: string };

function zodMsg(e: unknown) {
  if (e instanceof ZodError) return e.issues.map((i) => `${i.path.join(".") || "row"}: ${i.message}`).join("; ");
  return e instanceof Error ? e.message : String(e);
}

async function prepare(type: ImportType, rows: Record<string, string>[], actorId: string): Promise<{ ok: Prepared[]; errors: RowError[]; skipped: number }> {
  const ok: Prepared[] = [], errors: RowError[] = [];
  let skipped = 0;
  if (type === "customers") {
    const seenPhones = new Set<string>();
    const seenKyc = new Set<string>();
    for (const [i, r] of rows.entries()) {
      const n = i + 2; // spreadsheet row number (header is row 1)
      try {
        const st = INDIAN_STATES.find((s) => s.name.toLowerCase() === (r.state ?? "").toLowerCase());
        const d = customerSchema.parse({ name: r.name ?? "", phone: r.phone ?? "", email: r.email ?? "", addressLine: r.address ?? "", city: r.city ?? "", state: st?.name ?? r.state ?? "", stateCode: st?.code ?? "", pincode: r.pincode ?? "", aadhaar: r.aadhaar ?? "", pan: r.pan ?? "", gstin: r.gstin ?? "", notes: r.notes ?? "" });
        const dupKey = `${d.phone}|${d.name.toLowerCase()}`;
        if (seenPhones.has(dupKey) || (await db.customer.findFirst({ where: { phone: d.phone, name: { equals: d.name, mode: "insensitive" } }, select: { id: true } }))) { skipped++; continue; }
        seenPhones.add(dupKey);
        const aHash = d.aadhaar ? blindIndex(d.aadhaar) : null, pHash = d.pan ? blindIndex(d.pan) : null;
        for (const h of [aHash, pHash]) if (h && (seenKyc.has(h) || (await db.customer.findFirst({ where: { OR: [{ aadhaarHash: h }, { panHash: h }] }, select: { id: true } })))) throw new Error("Aadhaar or PAN already belongs to another customer");
        if (aHash) seenKyc.add(aHash); if (pHash) seenKyc.add(pHash);
        ok.push({ row: n, label: d.name, apply: (tx) => tx.customer.create({ data: {
          name: d.name, phone: d.phone, email: d.email ?? null, addressLine: d.addressLine ?? null, city: d.city ?? null, state: d.state ?? null, stateCode: d.stateCode ?? null, pincode: d.pincode ?? null, gstin: d.gstin ?? null, notes: d.notes ?? null,
          ...(d.aadhaar ? { aadhaarEnc: encryptString(d.aadhaar), aadhaarLast4: d.aadhaar.slice(-4), aadhaarHash: aHash } : {}),
          ...(d.pan ? { panEnc: encryptString(d.pan), panLast4: d.pan.slice(-4), panHash: pHash } : {}),
        } }) });
      } catch (e) { errors.push({ row: n, message: zodMsg(e) }); }
    }
  } else if (type === "inventory") {
    const models = await db.vehicleModel.findMany({ include: { variants: true } });
    const suppliers = await db.supplier.findMany({ select: { id: true, name: true } });
    const seen = new Set<string>();
    for (const [i, r] of rows.entries()) {
      const n = i + 2;
      try {
        const m = models.find((x) => x.name.toLowerCase() === (r.model ?? "").toLowerCase());
        if (!m) throw new Error(`Unknown model "${r.model ?? ""}". Add it in Website catalogue first.`);
        const v = r.variant ? m.variants.find((x) => x.name.toLowerCase() === r.variant.toLowerCase()) : undefined;
        if (r.variant && !v) throw new Error(`Model ${m.name} has no variant "${r.variant}"`);
        const sup = r.supplier ? suppliers.find((s) => s.name.toLowerCase() === r.supplier.toLowerCase()) : undefined;
        if (r.supplier && !sup) throw new Error(`Unknown supplier "${r.supplier}"`);
        const d = unitSchema.parse({ modelId: m.id, variantId: v?.id ?? "", color: r.colour ?? "", chassisNo: r.chassisno ?? "", motorNo: r.motorno ?? "", batteryNo: r.batteryno ?? "", chargerNo: r.chargerno ?? "", purchasePrice: money(r.cost ?? ""), supplierId: sup?.id ?? "", purchaseDate: normaliseDate(r.purchasedate ?? ""), notes: r.notes ?? "" });
        for (const [label, val] of [["Chassis", d.chassisNo], ["Motor", d.motorNo], ["Battery", d.batteryNo]] as const) {
          if (seen.has(`${label}:${val}`)) throw new Error(`${label} no. ${val} appears twice in this file`);
          seen.add(`${label}:${val}`);
        }
        const clash = await db.vehicleUnit.findFirst({ where: { OR: [{ chassisNo: d.chassisNo }, { motorNo: d.motorNo }, { batteryNo: d.batteryNo }] }, select: { chassisNo: true } });
        if (clash) throw new Error(`Already in inventory (${clash.chassisNo})`);
        ok.push({ row: n, label: d.chassisNo, apply: (tx) => tx.vehicleUnit.create({ data: { modelId: d.modelId, variantId: d.variantId ?? null, color: d.color, chassisNo: d.chassisNo, motorNo: d.motorNo, batteryNo: d.batteryNo, chargerNo: d.chargerNo ?? null, purchasePrice: d.purchasePrice, supplierId: d.supplierId ?? null, purchaseDate: dateOnly(d.purchaseDate), notes: d.notes ?? null, status: "IN_STOCK" } }) });
      } catch (e) { errors.push({ row: n, message: zodMsg(e) }); }
    }
  } else {
    const cats = await db.category.findMany();
    for (const [i, r] of rows.entries()) {
      const n = i + 2;
      try {
        const t = (r.type ?? "").toUpperCase();
        const type = t.startsWith("INC") || t === "CR" ? "INCOME" : t.startsWith("EXP") || t === "DR" ? "EXPENSE" : "";
        if (!type) throw new Error('type must be "income" or "expense"');
        const cat = cats.find((c) => c.type === type && c.name.toLowerCase() === (r.category ?? "").toLowerCase());
        if (!cat) throw new Error(`No ${type.toLowerCase()} category named "${r.category ?? ""}"`);
        const modeRaw = (r.mode || "CASH").toUpperCase().replace(/[\s-]+/g, "_");
        const mode = (PAYMENT_MODES as readonly string[]).includes(modeRaw) ? modeRaw : modeRaw === "BANK" || modeRaw === "NEFT" || modeRaw === "IMPS" || modeRaw === "RTGS" ? "BANK_TRANSFER" : modeRaw;
        // Same row imported twice gets the same key, so re-uploading a file does not double-count money.
        const clientRef = `imp:${sha256(JSON.stringify([r.date, type, cat.id, money(r.amount ?? ""), r.party, r.reference, r.notes, n])).slice(0, 56)}`;
        const d = transactionSchema.parse({ type, categoryId: cat.id, amount: money(r.amount ?? ""), date: normaliseDate(r.date ?? ""), mode, party: r.party ?? "", reference: r.reference ?? "", notes: r.notes ?? "", clientRef });
        if (await db.transaction.findUnique({ where: { clientRef }, select: { id: true } })) { skipped++; continue; }
        ok.push({ row: n, label: `${type === "INCOME" ? "+" : "−"}₹${d.amount}`, apply: (tx) => tx.transaction.create({ data: { type: d.type, categoryId: d.categoryId, amount: d.amount, date: dateOnly(d.date), mode: d.mode, party: d.party ?? null, reference: d.reference ?? null, notes: d.notes ?? null, clientRef, createdById: actorId } }) });
      } catch (e) { errors.push({ row: n, message: zodMsg(e) }); }
    }
  }
  return { ok, errors, skipped };
}

export type ImportReport = { type: ImportType; total: number; ready: number; skipped: number; errors: RowError[]; imported?: number };

/** Validates every row. With commit=true and zero errors, inserts all rows in one transaction (all or nothing). */
export async function runImport(type: ImportType, buf: Buffer, filename: string, actor: { id: string }, commit: boolean): Promise<ImportReport> {
  const rows = await readSheet(buf, filename);
  const { ok, errors, skipped } = await prepare(type, rows, actor.id);
  const report: ImportReport = { type, total: rows.length, ready: ok.length, skipped, errors: errors.slice(0, 200) };
  if (!commit || errors.length || !ok.length) return report;
  await db.$transaction(async (tx) => { for (const p of ok) await p.apply(tx); }, { timeout: 120_000 });
  await audit({ actorId: actor.id, action: "import", entity: IMPORT_TYPES[type].label, summary: `Imported ${ok.length} ${IMPORT_TYPES[type].label.toLowerCase()} from ${filename}${skipped ? ` (${skipped} duplicates skipped)` : ""}` });
  return { ...report, imported: ok.length };
}
