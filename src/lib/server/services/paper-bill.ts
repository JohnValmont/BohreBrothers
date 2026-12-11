import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit, snapshot } from "../audit";
import { BusinessError, createDraft, issueInvoice, recordInvoicePayment } from "./billing";
import { checkPaperBill, normalizePaperBill, paperBillNotes, paperVehicleDetails, PAPER_PAYMENT_MODES, type PaperBill } from "@/lib/core/paper-bill";
import { dateOnly, istDateString } from "@/lib/core/dates";
import { D, sum } from "@/lib/core/money";

type Actor = { id: string; name: string };

const s = z.string().max(500).default("");
export const paperBillSchema = z.object({
  billNo: s, billDate: s, customerName: s, customerNameEnglish: s, phone: s, address: s, city: s, model: s, color: s,
  chassisNo: s, motorNo: s, batteryNo: s, batterySpec: s, controllerNo: s, chargerNo: s, rate: s, gstRate: s, gstAmount: s, total: s,
  payments: z.array(z.object({ amount: z.string().max(20), date: z.string().max(20).default(""), mode: z.enum(PAPER_PAYMENT_MODES).default("CASH"), note: z.string().max(200).default("") })).max(20).default([]),
  amountPaid: s, balanceDue: s, remarks: z.string().max(2000).default(""), remarksEnglish: z.string().max(2000).default(""), uncertain: z.array(z.string().max(40)).max(40).default([]),
});

export type PaperImportInput = {
  bill: PaperBill;
  /** Catalogue model, needed only when the chassis is not in stock yet. */
  modelId?: string;
  /** Landed cost ex-GST for a vehicle not in stock yet (feeds profit reports). */
  purchasePrice?: string;
  issue: boolean;
  canAddStock: boolean;
};

export type PaperImportResult = { invoiceId: string; customerId: string; unitId: string; createdCustomer: boolean; createdUnit: boolean; issued: boolean; paymentsRecorded: number; photoDocId: string | null };

/**
 * Turns a checked paper bill into a bill in the system:
 *  customer (matched by mobile, else created) → vehicle (matched by chassis, else added to stock) → draft invoice →
 *  optionally issued, with each dated payment from the paper recorded as its own receipt → photo kept on the customer's file.
 * Blocking problems (missing chassis, sold vehicle, serials that disagree with stock, payments above total) stop it before
 * anything is written. Arithmetic warnings do not block: staff have already seen and accepted them on the review screen.
 */
export async function importPaperBill(input: PaperImportInput, actor: Actor, photo?: { store: () => Promise<{ storageKey: string; mime: string; size: number; sha256: string; fileName: string }> }): Promise<PaperImportResult> {
  const bill = normalizePaperBill(paperBillSchema.parse(input.bill) as PaperBill);
  const blocking = checkPaperBill(bill, istDateString()).filter((c) => c.level === "error");
  if (blocking.length) throw new BusinessError(blocking[0].message);
  if (bill.gstRate && !["0", "5", "12", "18", "28"].includes(bill.gstRate)) throw new BusinessError(`GST ${bill.gstRate}% is not a rate the bill can use. Correct it to 0, 5, 12, 18 or 28.`);
  const total = D(bill.total);
  const paid = sum(bill.payments.map((p) => p.amount));

  const agency = await db.agencyProfile.findUniqueOrThrow({ where: { id: 1 } });
  const name = (bill.customerNameEnglish || bill.customerName).slice(0, 120);

  // Customer and vehicle in one transaction so a failure leaves neither half-created.
  const { customer, createdCustomer, unit, createdUnit } = await db.$transaction(async (tx) => {
    let customer = await tx.customer.findFirst({ where: { phone: bill.phone }, orderBy: { createdAt: "asc" } });
    const createdCustomer = !customer;
    if (!customer) {
      customer = await tx.customer.create({
        data: { name, phone: bill.phone, addressLine: bill.address || null, city: bill.city || null, state: agency.stateName, stateCode: agency.stateCode, notes: bill.customerName && bill.customerName !== name ? `Name on paper bill: ${bill.customerName}` : null },
      });
      await audit({ actorId: actor.id, action: "create", entity: "Customer", entityId: customer.id, summary: `Added customer ${name} from paper bill ${bill.billNo}` }, tx);
    }

    let unit = await tx.vehicleUnit.findUnique({ where: { chassisNo: bill.chassisNo }, include: { model: true } });
    const createdUnit = !unit;
    if (unit) {
      if (unit.status === "SOLD") throw new BusinessError(`Vehicle ${unit.chassisNo} is already sold in the system. This bill may have been entered before.`);
      if (unit.status === "RESERVED" && unit.reservedForId && unit.reservedForId !== customer.id) throw new BusinessError(`Vehicle ${unit.chassisNo} is reserved for another customer.`);
      const clash = ([["motor", unit.motorNo, bill.motorNo], ["battery", unit.batteryNo, bill.batteryNo]] as const).find(([, a, b]) => b && a.toUpperCase() !== b);
      if (clash) throw new BusinessError(`Stock has chassis ${unit.chassisNo} with ${clash[0]} no. ${clash[1]}, but the bill reads ${clash[2]}. Correct the misread number, or fix the stock record first.`);
      const draft = await tx.invoiceItem.findFirst({ where: { unitId: unit.id, invoice: { status: "DRAFT" } }, select: { invoiceId: true } });
      if (draft) throw new BusinessError(`A draft bill for chassis ${unit.chassisNo} already exists. Open it from Billing instead of importing again.`);
    } else {
      if (!input.canAddStock) throw new BusinessError(`Chassis ${bill.chassisNo} is not in stock. Ask a manager to add it, or to import this bill.`);
      if (!input.modelId) throw new BusinessError(`Chassis ${bill.chassisNo} is not in stock. Choose its model so it can be added.`);
      const cost = input.purchasePrice?.trim();
      if (!cost || !/^\d+(\.\d{1,2})?$/.test(cost)) throw new BusinessError("Enter the purchase cost of this vehicle (excluding GST) so profit reports stay right.");
      const model = await tx.vehicleModel.findUniqueOrThrow({ where: { id: input.modelId } });
      unit = await tx.vehicleUnit.create({
        data: {
          modelId: model.id, color: bill.color || "—", chassisNo: bill.chassisNo, motorNo: bill.motorNo, batteryNo: bill.batteryNo, chargerNo: bill.chargerNo || null,
          purchasePrice: cost, purchaseDate: dateOnly(bill.billDate),
          notes: [`Added from paper bill ${bill.billNo || ""}`.trim(), bill.controllerNo && `Controller ${bill.controllerNo}`, bill.batterySpec && `Battery ${bill.batterySpec}`].filter(Boolean).join(". "),
        },
        include: { model: true },
      });
      await audit({ actorId: actor.id, action: "create", entity: "VehicleUnit", entityId: unit.id, summary: `Added ${model.name} ${unit.chassisNo} to stock from paper bill ${bill.billNo}` }, tx);
    }
    return { customer, createdCustomer, unit, createdUnit };
  });

  if (paid.gt(total)) throw new BusinessError("Payments on the bill are more than its total.");
  const sorted = [...bill.payments].map((p) => ({ ...p, date: p.date || bill.billDate })).sort((a, b) => a.date.localeCompare(b.date));
  const paymentText = sorted.map((p) => `₹${p.amount} ${p.mode.replace("_", " ").toLowerCase()} on ${p.date}`).join("; ");
  const notes = [paperBillNotes(bill), !input.issue && paymentText && `Payments on paper (record after issuing): ${paymentText}.`].filter(Boolean).join(" ").slice(0, 1000);

  const draft = await createDraft({
    customerId: customer.id, invoiceDate: bill.billDate, placeOfSupply: customer.stateCode ?? agency.stateCode, pricesIncludeGst: true,
    paymentMode: sorted[0]?.mode ?? "CASH", notes, templateId: "",
    items: [{
      kind: "VEHICLE", description: `${unit.model.name}${bill.model && !bill.model.toLowerCase().includes(unit.model.name.toLowerCase()) ? ` (${bill.model})` : ""}`.slice(0, 200),
      details: paperVehicleDetails(bill), hsn: unit.model.hsnCode, qty: "1", rate: total.toFixed(2), discount: "0", gstRate: (bill.gstRate || unit.model.gstRate.toFixed(0)) as "5", unitId: unit.id,
    }],
    sale: {},
  }, actor);

  let photoDocId: string | null = null;
  if (photo) {
    const st = await photo.store();
    const doc = await db.document.create({ data: { ...st, customerId: customer.id, category: "INVOICE", title: `Paper bill ${bill.billNo || ""} ${bill.billDate}`.replace(/\s+/g, " ").trim(), uploadedBy: actor.name } });
    photoDocId = doc.id;
  }
  const meta = (draft.meta ?? {}) as Record<string, unknown>;
  await db.invoice.update({ where: { id: draft.id }, data: { meta: snapshot({ ...meta, paperBill: { ...bill, photoDocId } }) } });

  let paymentsRecorded = 0;
  if (input.issue) {
    await issueInvoice(draft.id, actor);
    for (const p of sorted) {
      await recordInvoicePayment(draft.id, { amount: D(p.amount).toFixed(2), mode: p.mode, paidOn: p.date, notes: p.note ? `Paper bill: ${p.note}`.slice(0, 300) : "From paper bill" }, actor);
      paymentsRecorded++;
    }
    if (photoDocId) {
      const sale = await db.sale.findUnique({ where: { invoiceId: draft.id }, select: { id: true } });
      if (sale) await db.document.update({ where: { id: photoDocId }, data: { saleId: sale.id } });
    }
  }
  await audit({ actorId: actor.id, action: "import", entity: "Invoice", entityId: draft.id, summary: `Paper bill ${bill.billNo} for ${name} entered (${input.issue ? "issued" : "draft"})` });
  return { invoiceId: draft.id, customerId: customer.id, unitId: unit.id, createdCustomer, createdUnit, issued: input.issue, paymentsRecorded, photoDocId };
}
