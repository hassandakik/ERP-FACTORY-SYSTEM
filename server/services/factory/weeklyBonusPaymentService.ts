/**
 * Phase 15: one balanced USD payment voucher per immutable approved worker/week.
 * The worker/week payment claim remains after reversal; a second payment is forbidden.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { db } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { writeDaybookEntry } from "./factoryDaybookWriter";
import { logAudit } from "../helpers/auditHelpers";
import {
  payingAccountTx,
  expenseAccountTx,
  type TargetBonusPaymentActor,
} from "./target-bonus-payment/targetBonusPaymentService";
import type { WeeklyBonusPaymentCommand } from "./weeklyBonusPaymentPolicy";
import {
  assertPayableWeekTx,
  conflict,
  currentWeeklyClaimTx,
  firstRow,
  reviewedWeekTx,
  validId,
  type ReviewedWeek,
} from "./weeklyBonusPaymentChecks";
import { lockCompany } from "../../lib/companyLocks";

interface WeeklyPaymentResult {
  paymentId: number;
  reviewId: number;
  workerId: number;
  weekStart: string;
  amount: string;
  voucherId: number;
  replayed: boolean;
}

interface WeeklyPayment {
  companyId: number;
  review: ReviewedWeek;
  cashId: number;
  expenseId: number;
  paymentDate: string;
  actor: TargetBonusPaymentActor;
}

/** The week's existing payment, returned unchanged when it has the same details; anything else is refused. */
function replayedPayment(
  prior: Record<string, unknown>,
  review: ReviewedWeek,
  cashId: number,
  paymentDate: string
): WeeklyPaymentResult {
  if (
    prior.status !== "POSTED" ||
    String(prior.currency) !== "USD" ||
    String(prior.amount) !== review.amount ||
    Number(prior.cashAccountId) !== cashId ||
    String(prior.paymentDate) !== paymentDate
  )
    conflict("Weekly bonus was already posted or reversed with different details");
  return {
    paymentId: Number(prior.id),
    reviewId: review.reviewId,
    workerId: review.workerId,
    weekStart: review.weekStart,
    amount: review.amount,
    voucherId: Number(prior.voucherId),
    replayed: true,
  };
}

const paymentNarration = (review: ReviewedWeek) =>
  `Production Targets weekly flat bonus: ${review.workerName} (${review.weekStart}–${review.weekEnd})`;

async function postPaymentVoucherTx(tx: DbTransaction, payment: WeeklyPayment): Promise<number> {
  const { companyId, review, cashId, expenseId, paymentDate, actor } = payment;
  const narration = paymentNarration(review);
  const { voucher, replayed } = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Payment",
    voucherDate: paymentDate,
    sourceModule: "FACTORY",
    description: narration,
    currency: "USD",
    source: { type: "factory-target-weekly-bonus-review", id: `${companyId}:${review.reviewId}`, revision: "paid" },
    actor: {
      userId: actor.userId,
      username: actor.username,
      reason: "Approved Production Targets weekly flat bonus",
    },
    lines: [
      { ledgerAccountId: expenseId, debit: review.amount, narration },
      { ledgerAccountId: cashId, credit: review.amount, narration },
    ],
  });
  if (replayed) conflict("Weekly payment voucher exists without its claim; reconcile manually");
  return voucher.id;
}

/** Records the worker/week claim, its daybook line and its audit row for a posted voucher. */
async function recordPaymentTx(tx: DbTransaction, payment: WeeklyPayment, voucherId: number): Promise<number> {
  const { companyId, review, cashId, expenseId, paymentDate, actor } = payment;
  const inserted = firstRow(
    await tx.execute(sql`
    INSERT INTO factory_target_bonus_weekly_payments (
      company_id, review_id, worker_id, week_start, week_end, bonus_amount, currency_code,
      payment_date, cash_ledger_account_id, expense_ledger_account_id, payment_voucher_id, posted_by
    ) VALUES (
      ${companyId}, ${review.reviewId}, ${review.workerId},
      ${review.weekStart}::date, ${review.weekEnd}::date, ${review.amount}, 'USD',
      ${paymentDate}::date, ${cashId}, ${expenseId}, ${voucherId}, ${actor.userId}
    ) RETURNING id
  `)
  );
  if (!inserted) throw new HttpError(500, "Weekly payment claim was not recorded");
  const paymentId = Number(inserted.id);
  await writeDaybookEntry(tx, {
    companyId,
    txDate: paymentDate,
    txType: "PRODUCTION_TARGET_WEEKLY_BONUS_PAYMENT",
    referenceTable: "factory_target_bonus_weekly_payments",
    referenceId: paymentId,
    description: paymentNarration(review),
    currencyCode: "USD",
    amountCurrency: Number(review.amount),
    amountUsd: Number(review.amount),
    createdBy: actor.userId,
    metaJson: JSON.stringify({
      reviewId: review.reviewId,
      voucherId,
      workerId: review.workerId,
      weekStart: review.weekStart,
    }),
  });
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "create",
      tableName: "factory_target_bonus_weekly_payments",
      recordId: paymentId,
      recordIdentifier: `Weekly bonus review #${review.reviewId} payment #${paymentId}`,
      changes: {
        amount: { old: null, new: review.amount },
        cashAccountId: { old: null, new: cashId },
        voucherId: { old: null, new: voucherId },
      },
    },
    tx
  );
  return paymentId;
}

export async function postWeeklyBonusPayments(
  companyId: number,
  command: WeeklyBonusPaymentCommand,
  actor: TargetBonusPaymentActor
) {
  if (!validId(companyId)) throw HttpError.coded(400, "FACTORY_COMPANY_REQUIRED");
  if (!actor.userId) throw new HttpError(401, "Signed-in approver required");
  const { paymentDate } = command;
  return db.transaction(async (tx) => {
    await lockCompany(tx, "productionBonus", companyId);
    const cashId = await payingAccountTx(tx, companyId, command.cashAccountId);
    const results: WeeklyPaymentResult[] = [];
    let expenseId: number | null = null;
    for (const choice of command.selections) {
      const review = await reviewedWeekTx(tx, companyId, choice.weekStart, choice.workerId);
      if (review.amount !== choice.expectedAmount) conflict("Approved weekly amount changed; refresh before posting");
      const prior = await currentWeeklyClaimTx(tx, companyId, review.reviewId);
      if (prior) {
        results.push(replayedPayment(prior, review, cashId, paymentDate));
        continue;
      }
      await assertPayableWeekTx(tx, companyId, review, paymentDate);
      expenseId ??= await expenseAccountTx(tx, companyId);
      const payment = { companyId, review, cashId, expenseId, paymentDate, actor };
      const voucherId = await postPaymentVoucherTx(tx, payment);
      const paymentId = await recordPaymentTx(tx, payment, voucherId);
      const { reviewId, workerId, weekStart, amount } = review;
      results.push({ paymentId, reviewId, workerId, weekStart, amount, voucherId, replayed: false });
    }
    return {
      success: true,
      currency: "USD",
      paymentDate: command.paymentDate,
      cashAccountId: cashId,
      results,
      posted: results.filter((r) => !r.replayed).length,
      replayed: results.filter((r) => r.replayed).length,
    };
  });
}
