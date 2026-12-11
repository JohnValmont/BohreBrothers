"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { BusinessError } from "@/lib/server/services/billing";
import { forecloseEmi, getForeclosureQuote, recordEmiPayment } from "@/lib/server/services/emi";
import { paymentSchema, PAYMENT_MODES } from "@/lib/validation";
import { dateOnly } from "@/lib/core/dates";
import { z } from "zod";

export async function payEmi(planId: string, raw: Record<string, string>): Promise<ActionResult<{ paymentId: string; closed: boolean }>> {
  return run(async () => {
    const user = await assertPermission("payments.record");
    const p = paymentSchema.parse(raw);
    if (p.mode === "IN_HOUSE_EMI" || p.mode === "FINANCE") throw new BusinessError("Pick how the money was received (cash, UPI…).");
    const r = await recordEmiPayment(planId, p, { id: user.id, name: user.name });
    revalidatePath(`/admin/emi/${planId}`); revalidatePath("/admin/emi"); revalidatePath("/admin");
    return { paymentId: r.payment.id, closed: r.closed };
  }, "EMI payment recorded");
}

const fcSchema = z.object({ paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), chargePct: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/, "Charge like 2 or 2.5"), mode: z.enum(PAYMENT_MODES), reference: z.string().max(80).optional() });

export async function quoteForeclosure(planId: string, paidOn: string, chargePct: string): Promise<ActionResult<{ dueNow: string; futurePrincipal: string; charge: string; interestWaived: string; total: string }>> {
  return run(async () => {
    await assertPermission("emi.view");
    const d = fcSchema.pick({ paidOn: true, chargePct: true }).parse({ paidOn, chargePct });
    const q = await getForeclosureQuote(planId, dateOnly(d.paidOn), d.chargePct);
    return { dueNow: q.dueNow.toFixed(2), futurePrincipal: q.futurePrincipal.toFixed(2), charge: q.charge.toFixed(2), interestWaived: q.interestWaived.toFixed(2), total: q.total.toFixed(2) };
  });
}

export async function foreclose(planId: string, raw: Record<string, string>): Promise<ActionResult<{ paymentId: string }>> {
  return run(async () => {
    const user = await assertPermission("emi.manage");
    const d = fcSchema.parse(raw);
    if (d.mode === "IN_HOUSE_EMI" || d.mode === "FINANCE") throw new BusinessError("Pick how the money was received.");
    const r = await forecloseEmi(planId, { ...d, reference: d.reference || undefined }, { id: user.id, name: user.name });
    revalidatePath(`/admin/emi/${planId}`); revalidatePath("/admin/emi");
    return { paymentId: r.payment.id };
  }, "Loan foreclosed and closed");
}
