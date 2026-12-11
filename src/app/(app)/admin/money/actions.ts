"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import {
  billSchema, budgetSchema, closeDay, closeSchema, deleteBill, deleteMovement, movementSchema, payBill, payBillSchema,
  recordMovement, reopenDay, saveBill, setBudget,
} from "@/lib/server/services/money";

const fields = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const refresh = () => { revalidatePath("/admin/money"); revalidatePath("/admin/money/book"); revalidatePath("/admin/money/close"); revalidatePath("/admin/finance"); };

export async function saveMovement(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await recordMovement(movementSchema.parse(fields(form)), user);
    refresh();
  }, "Recorded");
}

export async function removeMovement(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await deleteMovement(id, user);
    refresh();
  }, "Deleted");
}

export async function submitDayClose(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("cash.close");
    await closeDay(closeSchema.parse(fields(form)), user);
    refresh();
  }, "Day closed");
}

export async function reopenDayClose(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await reopenDay(id, user);
    refresh();
  }, "Day reopened");
}

export async function saveBudget(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await setBudget(budgetSchema.parse(fields(form)), user);
    refresh();
  }, "Budget saved");
}

export async function saveMonthlyBill(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await saveBill(billSchema.parse(fields(form)), user);
    refresh();
  }, "Monthly bill saved");
}

export async function removeMonthlyBill(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("money.manage");
    await deleteBill(id, user);
    refresh();
  }, "Monthly bill removed");
}

export async function payMonthlyBill(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await assertPermission("finance.edit");
    await payBill(payBillSchema.parse(fields(form)), user);
    refresh();
  }, "Paid and added to expenses");
}
