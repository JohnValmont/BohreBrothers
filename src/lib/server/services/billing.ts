import "server-only";
import { Prisma, type PaymentMode } from "@prisma/client";
import { computeInvoice, isInterState, type LineInput } from "@/lib/core/gst";
import { buildSchedule } from "@/lib/core/emi";
import { addMonthsClamped, dateOnly, financialYear, toISODate } from "@/lib/core/dates";
import { D, paise, sum, toMoneyString } from "@/lib/core/money";
import { invoiceSchema, type InvoiceData, type InvoiceInput } from "@/lib/validation";
import { db, nextCounter, type Tx } from "../db";
import { audit, snapshot } from "../audit";
import { postIncome, unpost } from "./ledger";

export class BusinessError extends Error {}

type Actor = { id: string; name: string };

const fyOf = (d: Date) => financialYear(d);

export async function nextReceiptNo(tx: Tx, date: Date) {
  const fy = fyOf(date);
  const n = await nextCounter(tx, `receipt:${fy}`);
  return `RC/${fy}/${String(n).padStart(5, "0")}`;
}

function linesFromInput(items: InvoiceData["items"]): LineInput[] {
  return items.map((i) => ({
    kind: i.kind, description: i.description, details: i.details ?? null, hsn: i.hsn ?? null,
    qty: i.qty, rate: i.rate, discount: i.discount ?? "0", gstRate: i.gstRate, unitId: i.unitId ?? null,
  }));
}

async function totalsFor(tx: Tx, input: InvoiceData) {
  const agency = await tx.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const interState = isInterState(agency.stateCode, input.placeOfSupply);
  const t = computeInvoice(linesFromInput(input.items), { inclusive: input.pricesIncludeGst, interState });
  return { agency, interState, t };
}

function itemRows(t: ReturnType<typeof computeInvoice>) {
  return t.lines.map((l, idx) => ({
    position: idx + 1, kind: l.kind, description: l.description, details: l.details ?? null, hsn: l.hsn ?? null,
    qty: l.qty.toFixed(2), rate: l.rate.toFixed(2), discount: l.discount.toFixed(2), gstRate: l.gstRate.toFixed(2),
    taxable: l.taxable.toFixed(2), cgst: l.cgst.toFixed(2), sgst: l.sgst.toFixed(2), igst: l.igst.toFixed(2), total: l.total.toFixed(2),
    unitId: l.unitId ?? null,
  }));
}

function totalsData(t: ReturnType<typeof computeInvoice>) {
  return {
    subtotal: toMoneyString(t.subtotal), discountTotal: toMoneyString(t.discountTotal), cgst: toMoneyString(t.cgst),
    sgst: toMoneyString(t.sgst), igst: toMoneyString(t.igst), nonTaxable: toMoneyString(t.nonTaxable),
    roundOff: toMoneyString(t.roundOff), total: toMoneyString(t.total),
  };
}

function validateVehicleLines(input: InvoiceData) {
  const vehicles = input.items.filter((i) => i.kind === "VEHICLE");
  if (vehicles.length > 1) throw new BusinessError("One invoice can carry one vehicle. Create a separate invoice for each vehicle.");
  if (vehicles.length === 1 && !vehicles[0].unitId) throw new BusinessError("Pick the exact vehicle (chassis) from stock for the vehicle line.");
  if (input.emi && !vehicles.length) throw new BusinessError("In-house EMI needs a vehicle on the invoice.");
}

function metaFrom(input: InvoiceData): Prisma.InputJsonValue {
  return snapshot({ sale: input.sale ?? {}, emi: input.emi ?? null, initialPayment: input.initialPayment ?? null });
}

export async function createDraft(raw: InvoiceInput, actor: Actor) {
  const input = invoiceSchema.parse(raw);
  validateVehicleLines(input);
  return db.$transaction(async (tx) => {
    const { interState, t } = await totalsFor(tx, input);
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
    const inv = await tx.invoice.create({
      data: {
        status: "DRAFT", invoiceDate: dateOnly(input.invoiceDate), customerId: customer.id, billTo: billToSnapshot(customer),
        placeOfSupply: input.placeOfSupply, interState, pricesIncludeGst: input.pricesIncludeGst, paymentMode: input.paymentMode,
        notes: input.notes, templateId: input.templateId, meta: metaFrom(input), createdById: actor.id,
        ...totalsData(t), items: { create: itemRows(t) },
      },
    });
    await audit({ actorId: actor.id, action: "create", entity: "Invoice", entityId: inv.id, summary: `Draft invoice for ${customer.name}`, after: { total: inv.total } }, tx);
    return inv;
  });
}

export async function updateDraft(id: string, raw: InvoiceInput, actor: Actor) {
  const input = invoiceSchema.parse(raw);
  validateVehicleLines(input);
  return db.$transaction(async (tx) => {
    const before = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (before.status !== "DRAFT") throw new BusinessError("Only drafts can be edited this way.");
    const { interState, t } = await totalsFor(tx, input);
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
    const inv = await tx.invoice.update({
      where: { id },
      data: {
        invoiceDate: dateOnly(input.invoiceDate), customerId: customer.id, billTo: billToSnapshot(customer),
        placeOfSupply: input.placeOfSupply, interState, pricesIncludeGst: input.pricesIncludeGst, paymentMode: input.paymentMode,
        notes: input.notes, templateId: input.templateId ?? null, meta: metaFrom(input),
        ...totalsData(t), items: { create: itemRows(t) },
      },
    });
    await audit({ actorId: actor.id, action: "update", entity: "Invoice", entityId: id, summary: "Draft updated", before: { total: before.total }, after: { total: inv.total } }, tx);
    return inv;
  });
}

function billToSnapshot(c: { name: string; phone: string; email: string | null; addressLine: string | null; city: string | null; state: string | null; stateCode: string | null; pincode: string | null; gstin: string | null }) {
  return { name: c.name, phone: c.phone, email: c.email, address: [c.addressLine, c.city, c.state, c.pincode].filter(Boolean).join(", "), stateCode: c.stateCode, gstin: c.gstin };
}

type DraftMeta = { sale?: Partial<InvoiceData["sale"]>; emi?: InvoiceData["emi"] | null; initialPayment?: InvoiceData["initialPayment"] | null };

/**
 * Issues a draft: assigns the next gapless number for the financial year, marks the vehicle sold,
 * creates the sale register entry, EMI plan + schedule, the first receipt, ledger postings and commission —
 * all in one database transaction so a failure leaves nothing half-done.
 */
export async function issueInvoice(id: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    // Lock the invoice row so two clicks cannot issue it twice.
    const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
    if (!locked.length) throw new BusinessError("Invoice not found.");
    if (locked[0].status !== "DRAFT") throw new BusinessError("This invoice has already been issued.");
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { position: "asc" } }, customer: true } });
    const meta = (inv.meta ?? {}) as DraftMeta;
    const agency = await tx.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });

    const fy = fyOf(inv.invoiceDate);
    const seq = await nextCounter(tx, `invoice:${fy}`);
    const number = `${agency.invoicePrefix}/${fy}/${String(seq).padStart(5, "0")}`;
    const total = D(inv.total);

    // Vehicle
    const vehicleLine = inv.items.find((i) => i.kind === "VEHICLE");
    let saleId: string | null = null;
    if (vehicleLine?.unitId) {
      const unit = await tx.vehicleUnit.findUniqueOrThrow({ where: { id: vehicleLine.unitId }, include: { model: true } });
      if (unit.status === "SOLD") throw new BusinessError(`Vehicle ${unit.chassisNo} is already sold.`);
      if (unit.status === "RESERVED" && unit.reservedForId && unit.reservedForId !== inv.customerId) {
        throw new BusinessError(`Vehicle ${unit.chassisNo} is reserved for another customer.`);
      }
      await tx.vehicleUnit.update({ where: { id: unit.id }, data: { status: "SOLD", reservedForId: null } });
      const s = meta.sale ?? {};
      const financeType = meta.emi ? "IN_HOUSE_EMI" : inv.paymentMode === "FINANCE" ? "BANK_FINANCE" : "FULL_PAYMENT";
      const sale = await tx.sale.create({
        data: {
          customerId: inv.customerId, unitId: unit.id, invoiceId: inv.id, salespersonId: s.salespersonId || actor.id,
          saleDate: inv.invoiceDate, saleValue: vehicleLine.total, financeType,
          financerName: s.financerName, loanAmount: s.loanAmount,
          insurer: s.insurer, policyNo: s.policyNo,
          insuranceStart: s.insuranceStart ? dateOnly(s.insuranceStart) : null,
          insuranceExpiry: s.insuranceExpiry ? dateOnly(s.insuranceExpiry) : null,
          rtoStatus: unit.model.registrationRequired ? "PENDING" : "NOT_REQUIRED",
          warrantyStart: inv.invoiceDate,
          warrantyEnd: addMonthsClamped(inv.invoiceDate, unit.model.warrantyYears * 12),
          batteryWarrantyEnd: addMonthsClamped(inv.invoiceDate, unit.model.batteryWarrantyYears * 12),
          subsidyScheme: s.subsidyScheme, subsidyAmount: s.subsidyAmount,
          subsidyStatus: s.subsidyScheme ? "PENDING" : "NOT_APPLICABLE",
        },
      });
      saleId = sale.id;

      // Profit is measured on taxable value (GST is a pass-through for the dealer); unit cost is stored ex-GST.
      await postIncome(tx, {
        category: "Vehicle Sales", amount: vehicleLine.taxable.toFixed(2), costAmount: unit.purchasePrice.toFixed(2), modelId: unit.modelId,
        date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: inv.id, party: inv.customer.name, reference: number, createdById: actor.id,
      });

      const sp = await tx.user.findUnique({ where: { id: sale.salespersonId ?? actor.id } });
      if (sp && D(sp.commissionPct).gt(0)) {
        await tx.commission.create({ data: { userId: sp.id, saleId: sale.id, amount: toMoneyString(vehicleLine.taxable.times(sp.commissionPct).div(100)) } });
      }
    }
    // Other taxable income lines
    const acc = sum(inv.items.filter((i) => ["ACCESSORY", "BATTERY", "CHARGER", "OTHER_CHARGE"].includes(i.kind)).map((i) => i.taxable));
    const svc = sum(inv.items.filter((i) => i.kind === "SERVICE").map((i) => i.taxable));
    if (acc.gt(0)) await postIncome(tx, { category: "Accessories", amount: toMoneyString(acc), date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: inv.id, party: inv.customer.name, reference: number, createdById: actor.id });
    if (svc.gt(0)) await postIncome(tx, { category: "Service", amount: toMoneyString(svc), date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: inv.id, party: inv.customer.name, reference: number, createdById: actor.id });

    // Initial payment / down payment
    let paid = D(0);
    const downPayment = meta.emi ? D(meta.emi.downPayment) : null;
    const initialAmount = downPayment ?? (meta.initialPayment?.amount ? D(meta.initialPayment.amount) : D(0));
    if (initialAmount.gt(total)) throw new BusinessError("Payment received cannot exceed the invoice total.");
    if (initialAmount.gt(0)) {
      const mode: PaymentMode = (meta.initialPayment?.mode as PaymentMode) ?? "CASH";
      await tx.payment.create({
        data: {
          receiptNo: await nextReceiptNo(tx, inv.invoiceDate), customerId: inv.customerId, invoiceId: inv.id, amount: toMoneyString(initialAmount),
          mode: mode === "IN_HOUSE_EMI" ? "CASH" : mode, reference: meta.initialPayment?.reference, paidOn: inv.invoiceDate,
          kind: downPayment ? "DOWN_PAYMENT" : "INVOICE", receivedBy: actor.name,
        },
      });
      paid = initialAmount;
    }

    // In-house EMI
    if (meta.emi) {
      const e = meta.emi;
      const principal = total.minus(D(e.downPayment));
      if (principal.lte(0)) throw new BusinessError("Down payment covers the full amount; no EMI is needed.");
      const first = dateOnly(e.firstDueDate);
      if (first <= inv.invoiceDate) throw new BusinessError("First EMI date must be after the invoice date.");
      const sched = buildSchedule({ principal, annualRate: e.annualRate, tenureMonths: e.tenureMonths, method: e.method, firstDueDate: first });
      await tx.emiPlan.create({
        data: {
          customerId: inv.customerId, saleId, vehiclePrice: toMoneyString(total), downPayment: toMoneyString(e.downPayment), principal: toMoneyString(principal),
          annualRate: e.annualRate, method: e.method, tenureMonths: e.tenureMonths, startDate: first, dueDay: first.getUTCDate(),
          emiAmount: toMoneyString(sched.emi), totalInterest: toMoneyString(sched.totalInterest), totalPayable: toMoneyString(sched.totalPayable),
          processingFee: e.processingFee ?? "0", lateFeeType: e.lateFeeType, lateFeeValue: e.lateFeeValue ?? "0", graceDays: e.graceDays,
          installments: {
            create: sched.rows.map((r) => ({
              number: r.number, dueDate: r.dueDate, principal: r.principal.toFixed(2), interest: r.interest.toFixed(2), amount: r.amount.toFixed(2),
              openingBalance: r.openingBalance.toFixed(2), closingBalance: r.closingBalance.toFixed(2),
            })),
          },
        },
      });
      if (e.processingFee && D(e.processingFee).gt(0)) {
        await postIncome(tx, { category: "Late Fees & Charges", amount: toMoneyString(e.processingFee), date: inv.invoiceDate, mode: "CASH", sourceType: "INVOICE", sourceId: inv.id, notes: "EMI processing fee", party: inv.customer.name, createdById: actor.id });
      }
    }

    const issued = await tx.invoice.update({
      where: { id },
      data: { status: "ISSUED", number, fy, seq, issuedAt: new Date(), amountPaid: toMoneyString(paid), billTo: billToSnapshot(inv.customer), paymentMode: meta.emi ? "IN_HOUSE_EMI" : inv.paymentMode },
      include: { items: true },
    });
    await tx.invoiceVersion.create({ data: { invoiceId: id, version: 1, snapshot: snapshot(issued), reason: "Issued", changedBy: actor.name } });
    await audit({ actorId: actor.id, action: "issue", entity: "Invoice", entityId: id, summary: `Issued ${number} for ${inv.customer.name} — ₹${issued.total}` }, tx);
    if (saleId) await tx.lead.updateMany({ where: { phone: inv.customer.phone, status: { notIn: ["WON", "LOST"] } }, data: { status: "WON", customerId: inv.customerId } });
    return issued;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20000 });
}

/**
 * Edits an issued invoice. Every change creates a new version with the full previous snapshot and a reason.
 * Amounts can change only while no EMI plan exists and the new total is not below what was already received.
 */
export async function amendIssued(id: string, raw: InvoiceInput, reason: string, actor: Actor) {
  if (reason.trim().length < 5) throw new BusinessError("Give a reason for changing an issued invoice.");
  const input = invoiceSchema.parse(raw);
  validateVehicleLines(input);
  return db.$transaction(async (tx) => {
    const before = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { items: true, sale: { include: { emiPlan: true } } } });
    if (before.status !== "ISSUED") throw new BusinessError("Only issued invoices can be amended.");
    const { interState, t } = await totalsFor(tx, input);
    const amountsChanged = !t.total.eq(before.total) || t.lines.length !== before.items.length ||
      t.lines.some((l, i) => !before.items[i] || !l.total.eq(before.items[i].total) || (l.unitId ?? null) !== before.items[i].unitId);
    if (amountsChanged && before.sale?.emiPlan) throw new BusinessError("This sale has an EMI plan. Amounts cannot change; cancel and re-issue instead.");
    if (t.total.lt(before.amountPaid)) throw new BusinessError("New total is less than the amount already received.");
    if (input.customerId !== before.customerId) throw new BusinessError("The customer of an issued invoice cannot change; cancel and re-issue instead.");
    const oldUnit = before.items.find((i) => i.kind === "VEHICLE")?.unitId ?? null;
    const newUnit = input.items.find((i) => i.kind === "VEHICLE")?.unitId ?? null;
    if (oldUnit !== newUnit) throw new BusinessError("The vehicle on an issued invoice cannot be swapped; cancel and re-issue instead.");

    const customer = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
    const version = before.version + 1;
    const inv = await tx.invoice.update({
      where: { id },
      data: {
        invoiceDate: dateOnly(input.invoiceDate), billTo: billToSnapshot(customer), placeOfSupply: input.placeOfSupply, interState,
        pricesIncludeGst: input.pricesIncludeGst, paymentMode: before.paymentMode === "IN_HOUSE_EMI" ? "IN_HOUSE_EMI" : input.paymentMode, notes: input.notes, templateId: input.templateId ?? null,
        version, ...totalsData(t), items: { create: itemRows(t) },
      },
      include: { items: true, customer: true },
    });
    if (amountsChanged) {
      await unpost(tx, "INVOICE", id);
      const v = inv.items.find((i) => i.kind === "VEHICLE");
      if (v?.unitId) {
        const unit = await tx.vehicleUnit.findUniqueOrThrow({ where: { id: v.unitId } });
        await tx.sale.update({ where: { invoiceId: id }, data: { saleValue: v.total } });
        await postIncome(tx, { category: "Vehicle Sales", amount: v.taxable.toFixed(2), costAmount: unit.purchasePrice.toFixed(2), modelId: unit.modelId, date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: id, party: customer.name, reference: inv.number ?? undefined, createdById: actor.id });
      }
      const acc = sum(inv.items.filter((i) => ["ACCESSORY", "BATTERY", "CHARGER", "OTHER_CHARGE"].includes(i.kind)).map((i) => i.taxable));
      const svc = sum(inv.items.filter((i) => i.kind === "SERVICE").map((i) => i.taxable));
      if (acc.gt(0)) await postIncome(tx, { category: "Accessories", amount: toMoneyString(acc), date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: id, party: customer.name, reference: inv.number ?? undefined, createdById: actor.id });
      if (svc.gt(0)) await postIncome(tx, { category: "Service", amount: toMoneyString(svc), date: inv.invoiceDate, mode: inv.paymentMode, sourceType: "INVOICE", sourceId: id, party: customer.name, reference: inv.number ?? undefined, createdById: actor.id });
    }
    await tx.invoiceVersion.create({ data: { invoiceId: id, version, snapshot: snapshot(inv), reason, changedBy: actor.name } });
    await audit({ actorId: actor.id, action: "amend", entity: "Invoice", entityId: id, summary: `${inv.number} v${version}: ${reason}`, before: { total: before.total, items: before.items.length }, after: { total: inv.total, items: inv.items.length } }, tx);
    return inv;
  });
}

/** Cancels an issued invoice: the number is kept (never reused), the vehicle returns to stock and ledger lines are reversed. */
export async function cancelInvoice(id: string, reason: string, actor: Actor) {
  if (reason.trim().length < 5) throw new BusinessError("Give a reason for cancelling.");
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { sale: { include: { emiPlan: { include: { payments: true } } } }, payments: true } });
    if (inv.status === "CANCELLED") throw new BusinessError("Already cancelled.");
    if (inv.status === "DRAFT") {
      await tx.invoice.delete({ where: { id } });
      await audit({ actorId: actor.id, action: "delete", entity: "Invoice", entityId: id, summary: "Draft discarded" }, tx);
      return null;
    }
    if (inv.sale?.emiPlan?.payments.some((p) => p.kind === "EMI" || p.kind === "FORECLOSURE")) {
      throw new BusinessError("EMI instalments have been collected on this sale. Record a refund/return instead of cancelling.");
    }
    if (inv.sale) {
      if (inv.sale.emiPlan) await tx.emiPlan.delete({ where: { id: inv.sale.emiPlan.id } });
      await tx.commission.deleteMany({ where: { saleId: inv.sale.id } });
      await tx.sale.delete({ where: { id: inv.sale.id } });
      await tx.vehicleUnit.update({ where: { id: inv.sale.unitId }, data: { status: "IN_STOCK" } });
    }
    await unpost(tx, "INVOICE", id);
    const out = await tx.invoice.update({ where: { id }, data: { status: "CANCELLED", cancelReason: reason, version: inv.version + 1 } });
    await tx.invoiceVersion.create({ data: { invoiceId: id, version: out.version, snapshot: snapshot(out), reason: `Cancelled: ${reason}`, changedBy: actor.name } });
    await audit({ actorId: actor.id, action: "cancel", entity: "Invoice", entityId: id, summary: `${inv.number} cancelled: ${reason}` }, tx);
    return out;
  });
}

/** Receipt against an invoice balance (non-EMI sales, bank-finance disbursements, part payments). */
export async function recordInvoicePayment(invoiceId: string, p: { amount: string; mode: PaymentMode; paidOn: string; reference?: string; notes?: string }, actor: Actor) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { sale: { include: { emiPlan: true } } } });
    if (inv.status !== "ISSUED") throw new BusinessError("Payments can only be recorded on issued invoices.");
    if (inv.sale?.emiPlan) throw new BusinessError("This sale is on EMI; record the payment on the EMI plan.");
    const balance = D(inv.total).minus(inv.amountPaid);
    if (D(p.amount).gt(balance)) throw new BusinessError(`Amount exceeds the balance of ₹${balance.toFixed(2)}.`);
    const date = dateOnly(p.paidOn);
    const pay = await tx.payment.create({
      data: { receiptNo: await nextReceiptNo(tx, date), customerId: inv.customerId, invoiceId, amount: p.amount, mode: p.mode, paidOn: date, reference: p.reference, notes: p.notes, kind: "INVOICE", receivedBy: actor.name },
    });
    await tx.invoice.update({ where: { id: invoiceId }, data: { amountPaid: toMoneyString(D(inv.amountPaid).plus(p.amount)) } });
    await audit({ actorId: actor.id, action: "create", entity: "Payment", entityId: pay.id, summary: `${pay.receiptNo}: ₹${p.amount} against ${inv.number}` }, tx);
    return pay;
  });
}

export { paise, toISODate };
