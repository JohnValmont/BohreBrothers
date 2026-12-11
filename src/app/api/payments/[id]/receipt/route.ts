import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { renderReceiptPdf } from "@/lib/server/pdf/report-pdf";
import { formatDateIN } from "@/lib/core/dates";
import { amountInWords, D, formatINR } from "@/lib/core/money";
import { PAYMENT_MODE_LABEL } from "@/lib/validation";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user || !(can(user.role, "billing.view") || can(user.role, "emi.view"))) return NextResponse.json({ error: "Not allowed" }, { status: user ? 403 : 401 });
  const { id } = await params;
  const p = await db.payment.findUnique({ where: { id }, include: { customer: true, invoice: true, emiPlan: { include: { installments: true } }, allocations: { include: { installment: true } } } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const a = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  let balanceAfter: string | undefined;
  if (p.emiPlan) {
    // Outstanding as of this receipt: sum of everything allocated after it is not tracked per-receipt, so show current outstanding.
    const out = p.emiPlan.installments.reduce((s, i) => s.plus(D(i.principal).minus(i.paidPrincipal)).plus(D(i.interest).minus(i.paidInterest)), D(0));
    balanceAfter = formatINR(out, { symbol: false });
  } else if (p.invoice) balanceAfter = formatINR(D(p.invoice.total).minus(p.invoice.amountPaid), { symbol: false });
  const pdf = await renderReceiptPdf({
    agency: { legalName: a.legalName, address: `${a.addressLine1}, ${a.city} – ${a.pincode}`, gstin: a.gstin, phone: a.phone },
    receiptNo: p.receiptNo, date: formatDateIN(p.paidOn), customer: p.customer.name, phone: p.customer.phone,
    amount: formatINR(p.amount, { symbol: false }), amountWords: amountInWords(p.amount), mode: PAYMENT_MODE_LABEL[p.mode], reference: p.reference,
    against: p.emiPlan ? (p.kind === "FORECLOSURE" ? "foreclosure of EMI plan" : "EMI instalment(s)") : p.invoice ? `invoice ${p.invoice.number}` : "account",
    allocations: p.allocations.sort((x, y) => x.installment.number - y.installment.number).map((al) => ({ label: `Instalment ${al.installment.number} (due ${formatDateIN(al.installment.dueDate)})`, lateFee: formatINR(al.lateFee, { symbol: false }), interest: formatINR(al.interest, { symbol: false }), principal: formatINR(al.principal, { symbol: false }) })),
    balanceAfter, receivedBy: p.receivedBy, notes: p.notes,
  });
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Receipt-${p.receiptNo.replace(/\//g, "-")}.pdf"`, "Cache-Control": "private, no-store" } });
}
