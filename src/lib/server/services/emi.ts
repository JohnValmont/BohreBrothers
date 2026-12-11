import "server-only";
import type { EmiInstallment, EmiPlan, PaymentMode } from "@prisma/client";
import { allocatePayment, foreclosureQuote, installmentOutstanding, lateFee, type InstallmentState } from "@/lib/core/emi";
import { addDays, dateOnly, todayIST } from "@/lib/core/dates";
import { D, sum, toMoneyString } from "@/lib/core/money";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { BusinessError, nextReceiptNo } from "./billing";
import { postIncome } from "./ledger";

type Actor = { id: string; name: string };

const toState = (i: EmiInstallment): InstallmentState => ({
  id: i.id, number: i.number, dueDate: i.dueDate, principal: i.principal, interest: i.interest,
  paidPrincipal: i.paidPrincipal, paidInterest: i.paidInterest, lateFeeCharged: i.lateFeeCharged, lateFeePaid: i.lateFeePaid, status: i.status,
});

/** Late fee is assessed per instalment and only ever ratchets up (PER_DAY grows; FIXED/PERCENT are set once). */
export function assessedLateFee(plan: Pick<EmiPlan, "lateFeeType" | "lateFeeValue" | "graceDays">, inst: EmiInstallment, asOf: Date) {
  const o = installmentOutstanding(toState(inst));
  const unpaidEmi = o.interest.plus(o.principal);
  const fee = lateFee({ outstanding: unpaidEmi, dueDate: inst.dueDate, asOf, type: plan.lateFeeType, value: plan.lateFeeValue, graceDays: plan.graceDays });
  return fee.gt(inst.lateFeeCharged) ? fee : D(inst.lateFeeCharged);
}

export async function refreshLateFees(tx: Tx, plan: EmiPlan & { installments: EmiInstallment[] }, asOf: Date) {
  for (const inst of plan.installments) {
    if (inst.status === "PAID" || inst.status === "WAIVED" || inst.dueDate >= asOf) continue;
    const fee = assessedLateFee(plan, inst, asOf);
    if (!fee.eq(inst.lateFeeCharged)) {
      await tx.emiInstallment.update({ where: { id: inst.id }, data: { lateFeeCharged: toMoneyString(fee) } });
      inst.lateFeeCharged = fee as never;
    }
  }
}

export async function recordEmiPayment(planId: string, p: { amount: string; mode: PaymentMode; paidOn: string; reference?: string; notes?: string }, actor: Actor) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EmiPlan" WHERE id = ${planId} FOR UPDATE`;
    const plan = await tx.emiPlan.findUniqueOrThrow({ where: { id: planId }, include: { installments: { orderBy: { number: "asc" } }, customer: true } });
    if (plan.status !== "ACTIVE" && plan.status !== "DEFAULTED") throw new BusinessError("This EMI plan is closed.");
    const paidOn = dateOnly(p.paidOn);
    await refreshLateFees(tx, plan, paidOn);
    const { allocations, unapplied } = allocatePayment(p.amount, plan.installments.map(toState));
    if (unapplied.gt(0)) throw new BusinessError(`Payment is ₹${unapplied.toFixed(2)} more than everything outstanding on this plan. Use foreclosure or reduce the amount.`);

    const payment = await tx.payment.create({
      data: {
        receiptNo: await nextReceiptNo(tx, paidOn), customerId: plan.customerId, emiPlanId: plan.id, amount: p.amount, mode: p.mode,
        paidOn, reference: p.reference, notes: p.notes, kind: "EMI", receivedBy: actor.name,
        allocations: { create: allocations.map((a) => ({ installmentId: a.installmentId, lateFee: a.lateFee.toFixed(2), interest: a.interest.toFixed(2), principal: a.principal.toFixed(2) })) },
      },
    });
    for (const a of allocations) {
      const inst = plan.installments.find((i) => i.id === a.installmentId)!;
      const paidPrincipal = D(inst.paidPrincipal).plus(a.principal);
      const paidInterest = D(inst.paidInterest).plus(a.interest);
      const lateFeePaid = D(inst.lateFeePaid).plus(a.lateFee);
      const done = paidPrincipal.eq(inst.principal) && paidInterest.eq(inst.interest) && lateFeePaid.gte(inst.lateFeeCharged);
      await tx.emiInstallment.update({
        where: { id: inst.id },
        data: { paidPrincipal: toMoneyString(paidPrincipal), paidInterest: toMoneyString(paidInterest), lateFeePaid: toMoneyString(lateFeePaid), status: done ? "PAID" : "PARTIAL", paidAt: done ? paidOn : null },
      });
    }
    const interest = sum(allocations.map((a) => a.interest));
    const fees = sum(allocations.map((a) => a.lateFee));
    if (interest.gt(0)) await postIncome(tx, { category: "EMI Interest", amount: toMoneyString(interest), date: paidOn, mode: p.mode, sourceType: "PAYMENT", sourceId: payment.id, party: plan.customer.name, reference: payment.receiptNo, createdById: actor.id });
    if (fees.gt(0)) await postIncome(tx, { category: "Late Fees & Charges", amount: toMoneyString(fees), date: paidOn, mode: p.mode, sourceType: "PAYMENT", sourceId: payment.id, party: plan.customer.name, reference: payment.receiptNo, notes: "EMI late fee", createdById: actor.id });

    const remaining = await tx.emiInstallment.count({ where: { planId, status: { notIn: ["PAID", "WAIVED"] } } });
    if (remaining === 0) await tx.emiPlan.update({ where: { id: planId }, data: { status: "CLOSED", closedOn: paidOn } });
    await audit({ actorId: actor.id, action: "create", entity: "Payment", entityId: payment.id, summary: `${payment.receiptNo}: EMI ₹${p.amount} from ${plan.customer.name}` }, tx);
    return { payment, allocations, closed: remaining === 0 };
  });
}

export async function getForeclosureQuote(planId: string, asOf: Date, chargePct: string) {
  const plan = await db.emiPlan.findUniqueOrThrow({ where: { id: planId }, include: { installments: true } });
  const insts = plan.installments.map((i) => ({ ...toState(i), lateFeeCharged: i.dueDate < asOf && i.status !== "PAID" ? assessedLateFee(plan, i, asOf) : D(i.lateFeeCharged) }));
  return foreclosureQuote(insts, asOf, chargePct);
}

export async function forecloseEmi(planId: string, p: { paidOn: string; mode: PaymentMode; chargePct: string; reference?: string }, actor: Actor) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EmiPlan" WHERE id = ${planId} FOR UPDATE`;
    const plan = await tx.emiPlan.findUniqueOrThrow({ where: { id: planId }, include: { installments: { orderBy: { number: "asc" } }, customer: true } });
    if (plan.status !== "ACTIVE" && plan.status !== "DEFAULTED") throw new BusinessError("This EMI plan is closed.");
    const paidOn = dateOnly(p.paidOn);
    await refreshLateFees(tx, plan, paidOn);
    const q = foreclosureQuote(plan.installments.map(toState), paidOn, p.chargePct);
    const payment = await tx.payment.create({
      data: { receiptNo: await nextReceiptNo(tx, paidOn), customerId: plan.customerId, emiPlanId: plan.id, amount: toMoneyString(q.total), mode: p.mode, paidOn, reference: p.reference, kind: "FORECLOSURE", receivedBy: actor.name, notes: `Foreclosure; future interest waived ₹${q.interestWaived.toFixed(2)}, charge ₹${q.charge.toFixed(2)}` },
    });
    let interestCollected = D(0), feesCollected = D(q.charge);
    for (const inst of plan.installments) {
      if (inst.status === "PAID" || inst.status === "WAIVED") continue;
      const o = installmentOutstanding(toState(inst));
      const future = inst.dueDate > paidOn;
      interestCollected = interestCollected.plus(future ? 0 : o.interest);
      feesCollected = feesCollected.plus(o.lateFee);
      await tx.paymentAllocation.create({ data: { paymentId: payment.id, installmentId: inst.id, lateFee: toMoneyString(o.lateFee), interest: future ? "0" : toMoneyString(o.interest), principal: toMoneyString(o.principal) } });
      await tx.emiInstallment.update({
        where: { id: inst.id },
        data: {
          paidPrincipal: inst.principal, lateFeePaid: inst.lateFeeCharged, paidAt: paidOn,
          ...(future ? { interest: inst.paidInterest, amount: toMoneyString(D(inst.principal).plus(inst.paidInterest)), status: "PAID" as const } : { paidInterest: inst.interest, status: "PAID" as const }),
        },
      });
    }
    if (interestCollected.gt(0)) await postIncome(tx, { category: "EMI Interest", amount: toMoneyString(interestCollected), date: paidOn, mode: p.mode, sourceType: "PAYMENT", sourceId: payment.id, party: plan.customer.name, reference: payment.receiptNo, createdById: actor.id });
    if (feesCollected.gt(0)) await postIncome(tx, { category: "Late Fees & Charges", amount: toMoneyString(feesCollected), date: paidOn, mode: p.mode, sourceType: "PAYMENT", sourceId: payment.id, party: plan.customer.name, reference: payment.receiptNo, notes: "Foreclosure charge / late fees", createdById: actor.id });
    await tx.emiPlan.update({ where: { id: planId }, data: { status: "FORECLOSED", closedOn: paidOn } });
    await audit({ actorId: actor.id, action: "foreclose", entity: "EmiPlan", entityId: planId, summary: `Foreclosed for ${plan.customer.name}: ₹${q.total.toFixed(2)} (${payment.receiptNo})` }, tx);
    return { payment, quote: q };
  });
}

// ───────────────────────────── collections view ─────────────────────────────

export type InstallmentRow = EmiInstallment & { plan: EmiPlan & { customer: { id: string; name: string; phone: string } } };

export function outstandingOf(i: EmiInstallment, plan: EmiPlan, asOf: Date) {
  const o = installmentOutstanding(toState(i));
  const fee = i.dueDate < asOf ? assessedLateFee(plan, i, asOf) : D(i.lateFeeCharged);
  return { emi: o.interest.plus(o.principal), fee: fee.minus(i.lateFeePaid), total: o.interest.plus(o.principal).plus(fee.minus(i.lateFeePaid)) };
}

export async function collectionsSummary(asOf = todayIST(), upcomingDays = 7) {
  const open = await db.emiInstallment.findMany({
    where: { status: { in: ["PENDING", "PARTIAL"] }, plan: { status: { in: ["ACTIVE", "DEFAULTED"] } } },
    include: { plan: { include: { customer: { select: { id: true, name: true, phone: true } } } } },
    orderBy: { dueDate: "asc" },
  });
  const horizon = addDays(asOf, upcomingDays);
  const dueToday = open.filter((i) => i.dueDate.getTime() === asOf.getTime());
  const overdue = open.filter((i) => i.dueDate < asOf);
  const upcoming = open.filter((i) => i.dueDate > asOf && i.dueDate <= horizon);
  const byPlan = new Map<string, InstallmentRow[]>();
  for (const i of overdue) byPlan.set(i.planId, [...(byPlan.get(i.planId) ?? []), i]);
  const defaulters = [...byPlan.values()]
    .filter((list) => list.length >= 2 || list.some((i) => (asOf.getTime() - i.dueDate.getTime()) / 86400000 > 60))
    .map((list) => ({ plan: list[0].plan, count: list.length, amount: sum(list.map((i) => outstandingOf(i, i.plan, asOf).total)), oldest: list[0].dueDate }));

  const outstandingPrincipal = sum(open.map((i) => D(i.principal).minus(i.paidPrincipal)));
  const outstandingTotal = sum(open.map((i) => outstandingOf(i, i.plan, asOf).total));

  // Collection rate: of everything that fell due up to today, how much has been collected.
  const dueAgg = await db.emiInstallment.aggregate({
    where: { dueDate: { lte: asOf }, plan: { status: { not: "FORECLOSED" } } },
    _sum: { amount: true, paidPrincipal: true, paidInterest: true },
  });
  const dueAmt = D(dueAgg._sum.amount);
  const collectedAmt = D(dueAgg._sum.paidPrincipal).plus(D(dueAgg._sum.paidInterest));
  const collectionRate = dueAmt.gt(0) ? collectedAmt.div(dueAmt).times(100).toDecimalPlaces(1) : D(100);

  return {
    asOf, dueToday, overdue, upcoming, defaulters, outstandingPrincipal, outstandingTotal, collectionRate,
    overdueAmount: sum(overdue.map((i) => outstandingOf(i, i.plan, asOf).total)),
    dueTodayAmount: sum(dueToday.map((i) => outstandingOf(i, i.plan, asOf).total)),
    upcomingAmount: sum(upcoming.map((i) => outstandingOf(i, i.plan, asOf).total)),
  };
}
