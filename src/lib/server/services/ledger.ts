import "server-only";
import type { PaymentMode } from "@prisma/client";
import type { Tx } from "../db";

export const SYSTEM_CATEGORIES = {
  INCOME: ["Vehicle Sales", "Accessories", "Service", "EMI Interest", "Late Fees & Charges", "Insurance Commission", "Other Income"],
  EXPENSE: ["Rent", "Salary", "Electricity", "Marketing", "Transport & Freight", "Repairs & Maintenance", "Commission Paid", "Office Supplies", "Bank Charges", "Taxes & Fees", "Other Expense"],
} as const;

async function categoryId(tx: Tx, type: "INCOME" | "EXPENSE", name: string) {
  const c = await tx.category.upsert({
    where: { name_type: { name, type } },
    update: {},
    create: { name, type, system: true },
  });
  return c.id;
}

/** Auto-posts an income line that originates from another record (invoice, EMI payment). Read-only in the finance UI. */
export async function postIncome(tx: Tx, p: {
  category: (typeof SYSTEM_CATEGORIES.INCOME)[number]; amount: string; date: Date; mode: PaymentMode;
  sourceType: string; sourceId: string; party?: string; reference?: string; notes?: string; costAmount?: string; modelId?: string; createdById?: string;
}) {
  if (Number(p.amount) === 0 && !p.costAmount) return;
  await tx.transaction.create({
    data: {
      type: "INCOME", categoryId: await categoryId(tx, "INCOME", p.category), amount: p.amount, date: p.date, mode: p.mode,
      sourceType: p.sourceType, sourceId: p.sourceId, party: p.party, reference: p.reference, notes: p.notes,
      costAmount: p.costAmount, modelId: p.modelId, createdById: p.createdById,
    },
  });
}

export async function postExpense(tx: Tx, p: {
  category: (typeof SYSTEM_CATEGORIES.EXPENSE)[number]; amount: string; date: Date; mode: PaymentMode;
  sourceType: string; sourceId: string; party?: string; notes?: string; createdById?: string;
}) {
  await tx.transaction.create({
    data: {
      type: "EXPENSE", categoryId: await categoryId(tx, "EXPENSE", p.category), amount: p.amount, date: p.date, mode: p.mode,
      sourceType: p.sourceType, sourceId: p.sourceId, party: p.party, notes: p.notes, createdById: p.createdById,
    },
  });
}

/** Removes auto-posted lines for a source (used when an invoice is cancelled or re-issued after an edit). */
export async function unpost(tx: Tx, sourceType: string, sourceId: string) {
  await tx.transaction.updateMany({ where: { sourceType, sourceId, deletedAt: null }, data: { deletedAt: new Date() } });
}
