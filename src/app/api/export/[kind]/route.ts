import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { audit } from "@/lib/server/audit";
import { rateLimit } from "@/lib/server/rate-limit";
import { buildWorkbook, fileResponse, type ExportCol, type ExportRow } from "@/lib/server/export";
import { renderTablePdf, type Col } from "@/lib/server/pdf/report-pdf";
import { parseRange, plTotals, monthlyPL, expenseBreakdown, incomeBreakdown } from "@/lib/server/queries/analytics";
import { D, formatINR, sum } from "@/lib/core/money";
import { formatDateIN, toISODate, todayIST, addDays } from "@/lib/core/dates";

const KINDS = ["finance", "customers", "inventory", "emi"] as const;
type Kind = (typeof KINDS)[number];

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!can(user.role, "reports.export")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { kind } = await params;
  if (!KINDS.includes(kind as Kind)) return NextResponse.json({ error: "Unknown export" }, { status: 404 });
  if (!rateLimit(`export:${user.id}`, 60, 3_600_000)) return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429 });

  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = sp.format === "pdf" ? "pdf" : "xlsx";
  const agency = (await db.agencyProfile.findUnique({ where: { id: 1 } }))?.name ?? "Bohre Brothers EV";
  const stamp = toISODate(todayIST());
  const out = await (kind === "finance" ? finance(sp, format, agency) : kind === "customers" ? customers(format, agency) : kind === "inventory" ? inventory(sp, format, agency) : emi(format, agency));
  await audit({ actorId: user.id, action: "export", entity: "Report", summary: `Exported ${kind} (${format})${out.note ? ` · ${out.note}` : ""}` });
  return fileResponse(out.buf, `${kind}-${stamp}.${format}`, format);
}

type Out = { buf: Buffer | Uint8Array; note?: string };
const pdfCols = (cols: ExportCol[]): Col[] => cols.map((c) => ({ key: c.key, label: c.label, flex: (c.width ?? (c.kind === "date" ? 12 : c.kind === "int" ? 9 : c.kind === "money" ? 14 : 18)) / 14, align: c.kind === "money" || c.kind === "int" ? "right" : undefined }));
const pdfRows = (cols: ExportCol[], rows: ExportRow[]) => rows.map((r) => Object.fromEntries(cols.map((c) => {
  const v = r[c.key];
  if (v == null || v === "") return [c.key, ""];
  if (c.kind === "money") return [c.key, formatINR(v as string)];
  if (c.kind === "date") return [c.key, formatDateIN(v as Date)];
  return [c.key, String(v)];
})));

async function finance(sp: Record<string, string>, format: string, agency: string): Promise<Out> {
  const range = parseRange(sp);
  const type = sp.type === "INCOME" || sp.type === "EXPENSE" ? sp.type : undefined;
  const txns = await db.transaction.findMany({
    where: { deletedAt: null, date: { gte: range.from, lte: range.to }, ...(type ? { type } : {}) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }], include: { category: true },
  });
  const [t, months, exp, inc] = await Promise.all([plTotals(range), monthlyPL(range), expenseBreakdown(range, 50), incomeBreakdown(range)]);
  const cols: ExportCol[] = [
    { key: "date", label: "Date", kind: "date" }, { key: "type", label: "Type" }, { key: "category", label: "Category", width: 22 },
    { key: "amount", label: "Amount", kind: "money" }, { key: "cost", label: "Cost of goods", kind: "money" }, { key: "mode", label: "Mode" },
    { key: "party", label: "Party", width: 24 }, { key: "reference", label: "Reference" }, { key: "source", label: "Source" }, { key: "notes", label: "Notes", width: 30 },
  ];
  const rows: ExportRow[] = txns.map((x) => ({ date: x.date, type: x.type === "INCOME" ? "Income" : "Expense", category: x.category.name, amount: x.amount.toString(), cost: x.costAmount?.toString(), mode: x.mode, party: x.party, reference: x.reference, source: x.sourceType ? "Automatic" : "Manual", notes: x.notes }));
  const summary: [string, string][] = [["Income", formatINR(t.income)], ["Cost of vehicles sold", formatINR(t.cogs)], ["Gross profit", formatINR(t.grossProfit)], ["Operating expenses", formatINR(t.expense)], ["Net profit", formatINR(t.netProfit)]];
  if (format === "pdf") {
    const plCols: Col[] = [{ key: "label", label: "Month" }, { key: "income", label: "Income", align: "right" }, { key: "cogs", label: "Cost of goods", align: "right" }, { key: "opex", label: "Expenses", align: "right" }, { key: "profit", label: "Net profit", align: "right" }];
    const plRows = months.map((m) => ({ label: m.label, income: formatINR(m.income), cogs: formatINR(m.cogs), opex: formatINR(m.opex), profit: formatINR(m.profit) }));
    plRows.push({ label: "Total", income: formatINR(t.income), cogs: formatINR(t.cogs), opex: formatINR(t.expense), profit: formatINR(t.netProfit) });
    const expRows = exp.map((e) => ({ label: `Expense · ${e.label}`, income: "", cogs: "", opex: formatINR(e.amount), profit: "" }));
    const incRows = inc.map((e) => ({ label: `Income · ${e.label}`, income: formatINR(e.amount), cogs: "", opex: "", profit: "" }));
    return { buf: await renderTablePdf({ agency, title: "Profit & loss statement", subtitle: range.label, summary, columns: plCols, rows: [...plRows, ...incRows, ...expRows] }), note: range.label };
  }
  const buf = await buildWorkbook([
    { name: "Summary", title: `Profit & loss · ${range.label}`, columns: [{ key: "k", label: "Line", width: 28 }, { key: "v", label: "Amount", kind: "money" }],
      rows: [{ k: "Income", v: t.income.toString() }, { k: "Cost of vehicles sold", v: t.cogs.toString() }, { k: "Gross profit", v: t.grossProfit.toString() }, { k: "Operating expenses", v: t.expense.toString() }, { k: "Net profit", v: t.netProfit.toString() }] },
    { name: "Monthly P&L", columns: [{ key: "label", label: "Month" }, { key: "income", label: "Income", kind: "money" }, { key: "cogs", label: "Cost of goods", kind: "money" }, { key: "opex", label: "Expenses", kind: "money" }, { key: "profit", label: "Net profit", kind: "money" }],
      rows: months.map((m) => ({ ...m })) },
    { name: "Transactions", columns: cols, rows, totals: { type: "Net (income − expenses)", amount: sum(txns.map((x) => (x.type === "INCOME" ? x.amount : D(x.amount).neg()))).toString() } },
  ]);
  return { buf, note: range.label };
}

async function customers(format: string, agency: string): Promise<Out> {
  const list = await db.customer.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { sales: true } } } });
  // KYC is exported masked only. Full Aadhaar/PAN never leave the database in bulk.
  const cols: ExportCol[] = [
    { key: "name", label: "Name", width: 24 }, { key: "phone", label: "Mobile" }, { key: "email", label: "Email", width: 32 }, { key: "city", label: "City" },
    { key: "state", label: "State" }, { key: "pincode", label: "PIN" }, { key: "aadhaar", label: "Aadhaar (masked)" }, { key: "pan", label: "PAN (masked)" },
    { key: "gstin", label: "GSTIN" }, { key: "purchases", label: "Vehicles bought", kind: "int" }, { key: "since", label: "Customer since", kind: "date" },
  ];
  const rows: ExportRow[] = list.map((c) => ({ name: c.name, phone: c.phone, email: c.email, city: c.city, state: c.state, pincode: c.pincode, aadhaar: c.aadhaarLast4 ? `XXXX XXXX ${c.aadhaarLast4}` : "", pan: c.panLast4 ? `XXXXXX${c.panLast4}` : "", gstin: c.gstin, purchases: c._count.sales, since: c.createdAt }));
  if (format === "pdf") return { buf: await renderTablePdf({ agency, title: "Customers", subtitle: `${list.length} customers · KYC masked`, columns: pdfCols(cols), rows: pdfRows(cols, rows), landscape: true, dense: true }) };
  return { buf: await buildWorkbook([{ name: "Customers", columns: cols, rows }]) };
}

async function inventory(sp: Record<string, string>, format: string, agency: string): Promise<Out> {
  if (sp.view === "sold") {
    const sales = await db.sale.findMany({ orderBy: { saleDate: "desc" }, include: { customer: { select: { name: true, phone: true } }, unit: { include: { model: true, variant: true } }, invoice: { select: { number: true } } } });
    const cols: ExportCol[] = [
      { key: "date", label: "Sale date", kind: "date", width: 14 }, { key: "invoice", label: "Invoice", width: 21 }, { key: "customer", label: "Customer", width: 22 }, { key: "phone", label: "Mobile" },
      { key: "vehicle", label: "Vehicle", width: 22 }, { key: "color", label: "Colour" }, { key: "chassis", label: "Chassis no.", width: 23 }, { key: "motor", label: "Motor no.", width: 21 },
      { key: "battery", label: "Battery no.", width: 18 }, { key: "charger", label: "Charger no." }, { key: "reg", label: "Registration" }, { key: "finance", label: "Payment" },
      { key: "value", label: "Sale value", kind: "money" }, { key: "cost", label: "Cost", kind: "money" }, { key: "margin", label: "Margin", kind: "money" },
    ];
    const rows: ExportRow[] = sales.map((s) => ({ date: s.saleDate, invoice: s.invoice?.number, customer: s.customer.name, phone: s.customer.phone, vehicle: `${s.unit.model.name}${s.unit.variant ? ` ${s.unit.variant.name}` : ""}`, color: s.unit.color, chassis: s.unit.chassisNo, motor: s.unit.motorNo, battery: s.unit.batteryNo, charger: s.unit.chargerNo, reg: s.registrationNo, finance: s.financeType.replace(/_/g, " ").toLowerCase(), value: s.saleValue.toString(), cost: s.unit.purchasePrice.toString(), margin: D(s.saleValue).minus(s.unit.purchasePrice).toString() }));
    if (format === "pdf") return { buf: await renderTablePdf({ agency, title: "Sold-vehicle register", subtitle: `${sales.length} vehicles`, columns: pdfCols(cols.filter((c) => !["charger", "color", "finance"].includes(c.key))), rows: pdfRows(cols, rows), landscape: true, dense: true }) };
    return { buf: await buildWorkbook([{ name: "Sold register", columns: cols, rows, totals: { customer: "Total", value: sum(sales.map((s) => s.saleValue)).toString(), cost: sum(sales.map((s) => s.unit.purchasePrice)).toString(), margin: sum(sales.map((s) => D(s.saleValue).minus(s.unit.purchasePrice))).toString() } }]), note: "sold register" };
  }
  const units = await db.vehicleUnit.findMany({ where: { status: { in: ["IN_STOCK", "RESERVED"] } }, orderBy: { purchaseDate: "asc" }, include: { model: true, variant: true, supplier: { select: { name: true } } } });
  const cols: ExportCol[] = [
    { key: "vehicle", label: "Vehicle", width: 22 }, { key: "color", label: "Colour" }, { key: "chassis", label: "Chassis no.", width: 23 }, { key: "motor", label: "Motor no.", width: 21 },
    { key: "battery", label: "Battery no.", width: 18 }, { key: "charger", label: "Charger no." }, { key: "supplier", label: "Supplier", width: 22 }, { key: "purchased", label: "Purchased", kind: "date" },
    { key: "status", label: "Status" }, { key: "cost", label: "Cost (ex-GST)", kind: "money" }, { key: "list", label: "List price", kind: "money" },
  ];
  const rows: ExportRow[] = units.map((u) => ({ vehicle: `${u.model.name}${u.variant ? ` ${u.variant.name}` : ""}`, color: u.color, chassis: u.chassisNo, motor: u.motorNo, battery: u.batteryNo, charger: u.chargerNo, supplier: u.supplier?.name, purchased: u.purchaseDate, status: u.status.replace("_", " ").toLowerCase(), cost: u.purchasePrice.toString(), list: (u.variant?.price ?? u.model.basePrice).toString() }));
  if (format === "pdf") return { buf: await renderTablePdf({ agency, title: "Stock register", subtitle: `${units.length} vehicles in stock or reserved`, columns: pdfCols(cols), rows: pdfRows(cols, rows), landscape: true, dense: true }) };
  return { buf: await buildWorkbook([{ name: "Stock", columns: cols, rows, totals: { vehicle: "Total", cost: sum(units.map((u) => u.purchasePrice)).toString() } }]), note: "stock" };
}

async function emi(format: string, agency: string): Promise<Out> {
  const today = todayIST();
  const plans = await db.emiPlan.findMany({ orderBy: { createdAt: "desc" }, include: { customer: { select: { name: true, phone: true } }, installments: true } });
  const cols: ExportCol[] = [
    { key: "customer", label: "Customer", width: 22 }, { key: "phone", label: "Mobile" }, { key: "status", label: "Status" }, { key: "method", label: "Interest" },
    { key: "rate", label: "Rate % p.a." }, { key: "principal", label: "Financed", kind: "money" }, { key: "emi", label: "EMI", kind: "money" }, { key: "tenure", label: "Months", kind: "int" },
    { key: "paidCount", label: "Paid", kind: "int" }, { key: "outstanding", label: "Principal outstanding", kind: "money" }, { key: "overdue", label: "Overdue now", kind: "money" },
    { key: "overdueCount", label: "Overdue EMIs", kind: "int" }, { key: "next", label: "Next due", kind: "date" },
  ];
  const rows: ExportRow[] = plans.map((p) => {
    const open = p.installments.filter((i) => i.status !== "PAID" && i.status !== "WAIVED");
    const late = open.filter((i) => addDays(i.dueDate, p.graceDays) < today);
    const due = (i: (typeof open)[number]) => D(i.amount).minus(i.paidPrincipal).minus(i.paidInterest).plus(i.lateFeeCharged).minus(i.lateFeePaid);
    const next = open.sort((a, b) => +a.dueDate - +b.dueDate)[0];
    return {
      customer: p.customer.name, phone: p.customer.phone, status: p.status.toLowerCase(), method: p.method === "FLAT" ? "Flat" : "Reducing", rate: p.annualRate.toString(),
      principal: p.principal.toString(), emi: p.emiAmount.toString(), tenure: p.tenureMonths, paidCount: p.installments.length - open.length,
      outstanding: p.status === "ACTIVE" ? sum(open.map((i) => D(i.principal).minus(i.paidPrincipal))).toString() : "0",
      overdue: sum(late.map(due)).toString(), overdueCount: late.length, next: p.status === "ACTIVE" ? next?.dueDate : undefined,
    };
  });
  if (format === "pdf") return { buf: await renderTablePdf({ agency, title: "EMI book", subtitle: `${plans.length} plans as of ${formatDateIN(today)}`, columns: pdfCols(cols), rows: pdfRows(cols, rows), landscape: true, dense: true }) };
  return { buf: await buildWorkbook([{ name: "EMI plans", title: `EMI book as of ${formatDateIN(today)}`, columns: cols, rows, totals: { customer: "Total", principal: sum(plans.map((p) => p.principal)).toString(), outstanding: sum(rows.map((r) => r.outstanding as string)).toString(), overdue: sum(rows.map((r) => r.overdue as string)).toString() } }]) };
}
