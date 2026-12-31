import { and, desc, eq } from "drizzle-orm";
import { splitVoucherPlans, type SplitVoucherPlan } from "@shared/schema";
import { buildSplitVoucherSchedule, type SplitVoucherInput } from "@shared/splitVoucherSchedule";
import { db, type DbTransaction } from "../../../db";
import { writeAuditEvent } from "../../audit";
import { companyBusinessDate } from "../companyBusinessDate";
import { companyClosedThrough, isDateInClosedPeriod } from "../scheduledPostingScope";
import { PREPAID_EXPENSE_ACCOUNT_CODE } from "../system-accounts/prepaidExpenseSystemAccount";
import { ensureSystemAccounts } from "../system-accounts/systemAccounts";
import { postSplitVoucher, refuse, upfrontFingerprint, validateSplitAccounts } from "./splitVoucherPosting";

function validatePlanDates(input: SplitVoucherInput, today: string, firstDate: string) {
  if (input.mode === "prepaid") {
    if (!input.prepaidAccountId || !input.paymentDate || input.paymentDate > today || input.paymentDate > firstDate) {
      refuse("Choose a prepaid account and an actual payment date on or before the first journal date");
    }
  } else if (input.prepaidAccountId || input.paymentDate) {
    refuse("Scheduled payments do not have an upfront payment");
  }
}

export async function postDueSplitPeriods(tx: DbTransaction, plan: SplitVoucherPlan, today: string) {
  const pending = plan.periods.find((period) => !period.voucherId);
  if (plan.cancelled || !pending || pending.date > today) return plan;
  const closedThrough = await companyClosedThrough(plan.companyId, tx);
  if (isDateInClosedPeriod(closedThrough, pending.date)) refuse("The next scheduled journal falls in a closed period");
  await validateSplitAccounts(tx, plan.input, plan.input.mode === "scheduled");
  if (plan.input.mode === "prepaid") {
    if (
      !plan.upfrontVoucherId ||
      (await upfrontFingerprint(tx, plan.companyId, plan.upfrontVoucherId)) !== plan.upfrontFingerprint
    ) {
      refuse("The original prepaid voucher changed; cancel the remaining schedule or restore the original posting");
    }
  }
  const posting = await postSplitVoucher(tx, plan, pending);
  const periods = plan.periods.map((period) => (period.date === pending.date ? { ...period, ...posting } : period));
  const [updated] = await tx
    .update(splitVoucherPlans)
    .set({
      periods,
      nextRunDate: periods.find((period) => !period.voucherId)?.date ?? null,
      lastError: null,
    })
    .where(eq(splitVoucherPlans.id, plan.id))
    .returning();
  return updated;
}

async function insertPlan(tx: DbTransaction, input: SplitVoucherInput, createdBy: string) {
  const periods = buildSplitVoucherSchedule(input);
  const today = await companyBusinessDate(input.companyId, tx);
  validatePlanDates(input, today, periods[0].date);
  const [plan] = await tx
    .insert(splitVoucherPlans)
    .values({
      companyId: input.companyId,
      requestId: input.requestId,
      input,
      periods,
      createdBy,
      nextRunDate: periods[0].date,
    })
    .onConflictDoNothing()
    .returning();
  if (plan) return { plan, today };
  const [existing] = await tx
    .select()
    .from(splitVoucherPlans)
    .where(and(eq(splitVoucherPlans.companyId, input.companyId), eq(splitVoucherPlans.requestId, input.requestId)));
  // JSONB key order is not preserved. Compare against the schema's canonical key order.
  if (
    !existing ||
    Object.keys(input).some(
      (key) => input[key as keyof SplitVoucherInput] !== existing.input[key as keyof SplitVoucherInput]
    )
  ) {
    refuse("This request is already linked to a different split plan");
  }
  return { plan: existing, today, replayed: true };
}

async function resolvePrepaidInput(tx: DbTransaction, input: SplitVoucherInput): Promise<SplitVoucherInput> {
  if (input.mode !== "prepaid" || input.prepaidAccountId !== null) return input;
  const [status] = await ensureSystemAccounts(tx, input.companyId, [PREPAID_EXPENSE_ACCOUNT_CODE]);
  if (status.state !== "created" && status.state !== "ok" && status.state !== "reused_by_name") {
    refuse("The general prepaid expense account is not available. Choose an existing prepaid asset account.");
  }
  return { ...input, prepaidAccountId: status.accountId };
}

export async function createSplitVoucherPlan(request: SplitVoucherInput, userId: string) {
  return db.transaction(async (tx) => {
    const input = await resolvePrepaidInput(tx, request);
    const { plan, today, replayed } = await insertPlan(tx, input, userId);
    if (replayed) return plan;
    await validateSplitAccounts(tx, input);
    let current = plan;
    if (input.mode === "prepaid") {
      if (!input.paymentDate) refuse("Choose the actual payment date");
      const upfront = await postSplitVoucher(tx, plan, { date: input.paymentDate, amount: input.total }, true);
      const fingerprint = await upfrontFingerprint(tx, input.companyId, upfront.voucherId);
      [current] = await tx
        .update(splitVoucherPlans)
        .set({ upfrontVoucherId: upfront.voucherId, upfrontFingerprint: fingerprint })
        .where(eq(splitVoucherPlans.id, plan.id))
        .returning();
    }
    // Any journal already due posts in the same transaction as the plan.
    while (current.nextRunDate && current.nextRunDate <= today) {
      current = await postDueSplitPeriods(tx, current, today);
    }
    await writeAuditEvent(
      {
        userId,
        companyId: input.companyId,
        action: "create",
        tableName: "split_voucher_plans",
        recordId: current.id,
        recordIdentifier: input.requestId,
        changes: { schedule: { new: input }, periods: { new: current.periods } },
      },
      tx
    );
    return current;
  });
}

export function listSplitVoucherPlans(companyId: number) {
  return db
    .select()
    .from(splitVoucherPlans)
    .where(eq(splitVoucherPlans.companyId, companyId))
    .orderBy(desc(splitVoucherPlans.id));
}

export async function cancelSplitVoucherPlan(companyId: number, id: number, userId: string) {
  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(splitVoucherPlans)
      .where(and(eq(splitVoucherPlans.companyId, companyId), eq(splitVoucherPlans.id, id)))
      .for("update");
    if (!plan) refuse("Split voucher plan not found");
    if (plan.cancelled || !plan.nextRunDate) return plan;
    const [updated] = await tx
      .update(splitVoucherPlans)
      .set({ cancelled: true, nextRunDate: null })
      .where(eq(splitVoucherPlans.id, id))
      .returning();
    await writeAuditEvent(
      {
        userId,
        companyId,
        action: "update",
        tableName: "split_voucher_plans",
        recordId: id,
        recordIdentifier: plan.requestId,
        changes: { cancelled: { old: false, new: true }, nextRunDate: { old: plan.nextRunDate, new: null } },
      },
      tx
    );
    return updated;
  });
}
