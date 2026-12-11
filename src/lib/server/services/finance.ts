import "server-only";
import type { z } from "zod";
import { dateOnly } from "@/lib/core/dates";
import { transactionSchema } from "@/lib/validation";
import { db } from "../db";
import { audit } from "../audit";
import { BusinessError } from "./billing";

type Actor = { id: string; name: string };
export type TxnInput = z.infer<typeof transactionSchema>;

export async function createTransaction(input: TxnInput, actor: Actor) {
  const cat = await db.category.findUnique({ where: { id: input.categoryId } });
  if (!cat || cat.type !== input.type) throw new BusinessError("Pick a category that matches income/expense.");
  if (input.clientRef) {
    const dup = await db.transaction.findUnique({ where: { clientRef: input.clientRef } });
    if (dup) return dup; // idempotent replay from the offline queue
  }
  const t = await db.transaction.create({
    data: { type: input.type, categoryId: input.categoryId, amount: input.amount, date: dateOnly(input.date), mode: input.mode, party: input.party, reference: input.reference, notes: input.notes, clientRef: input.clientRef, createdById: actor.id },
  });
  await audit({ actorId: actor.id, action: "create", entity: "Transaction", entityId: t.id, summary: `${input.type === "INCOME" ? "Income" : "Expense"} ₹${input.amount} · ${cat.name}`, after: t });
  return t;
}

export async function updateTransaction(id: string, input: TxnInput, actor: Actor) {
  const before = await db.transaction.findUniqueOrThrow({ where: { id } });
  if (before.sourceType) throw new BusinessError("This entry was posted automatically from a bill or receipt. Edit the source document instead.");
  if (before.deletedAt) throw new BusinessError("This entry has been deleted.");
  const t = await db.transaction.update({
    where: { id },
    data: { type: input.type, categoryId: input.categoryId, amount: input.amount, date: dateOnly(input.date), mode: input.mode, party: input.party ?? null, reference: input.reference ?? null, notes: input.notes ?? null },
  });
  await audit({ actorId: actor.id, action: "update", entity: "Transaction", entityId: id, summary: `Edited entry ₹${before.amount} → ₹${t.amount}`, before, after: t });
  return t;
}

export async function deleteTransaction(id: string, actor: Actor) {
  const before = await db.transaction.findUniqueOrThrow({ where: { id } });
  if (before.sourceType) throw new BusinessError("Automatic entries are removed by cancelling the source bill.");
  await db.transaction.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ actorId: actor.id, action: "delete", entity: "Transaction", entityId: id, summary: `Deleted entry ₹${before.amount}`, before });
}
