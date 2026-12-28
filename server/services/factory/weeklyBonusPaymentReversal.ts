/**
 * Reversal of a weekly production bonus payment: one balanced receipt voucher.
 * The worker/week payment claim stays, so the same week cannot be paid twice.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { db } from "../../db";
import { HttpError } from "../../lib/httpHandlers";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { writeDaybookEntry } from "./factoryDaybookWriter";
import { logAudit } from "../helpers/auditHelpers";
import type { TargetBonusPaymentActor } from "./target-bonus-payment/targetBonusPaymentService";
import { isRealBonusDate } from "./targetBonusPaymentPolicy";
import { conflict, firstRow, validId } from "./weeklyBonusPaymentChecks";
import { lockCompany } from "../../lib/companyLocks";

async function lockedPaymentTx(tx: DbTransaction, companyId: number, paymentId: number) {
  return firstRow(
    await tx.execute(sql`
    SELECT id, review_id AS "reviewId", bonus_amount::text AS amount,
      payment_date::text AS "paymentDate", week_start::text AS "weekStart",
      cash_ledger_account_id AS "cashAccountId",
      expense_ledger_account_id AS "expenseAccountId",
      status, reversal_voucher_id AS "reversalVoucherId"
    FROM factory_target_bonus_weekly_payments
    WHERE company_id = ${companyId} AND id = ${paymentId} FOR UPDATE
  `)
  );
}

interface RecordedReversal {
  companyId: number;
  paymentId: number;
  reversalDate: string;
  narration: string;
  row: Record<string, unknown>;
  voucherId: number;
  actor: TargetBonusPaymentActor;
}

/** The daybook line and audit row of a posted reversal. */
async function recordReversalTx(tx: DbTransaction, reversal: RecordedReversal): Promise<void> {
  const { companyId, paymentId, reversalDate, narration, row, voucherId, actor } = reversal;
  const amount = Number(row.amount);
  await writeDaybookEntry(tx, {
    companyId,
    txDate: reversalDate,
    txType: "PRODUCTION_TARGET_WEEKLY_BONUS_REVERSAL",
    referenceTable: "factory_target_bonus_weekly_payments",
    referenceId: paymentId,
    description: narration,
    currencyCode: "USD",
    amountCurrency: -amount,
    amountUsd: -amount,
    createdBy: actor.userId,
    metaJson: JSON.stringify({ reviewId: row.reviewId, voucherId, weekStart: row.weekStart }),
  });
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "update",
      tableName: "factory_target_bonus_weekly_payments",
      recordId: paymentId,
      recordIdentifier: `Production weekly bonus payment #${paymentId} reversed`,
      changes: { status: { old: "POSTED", new: "REVERSED" }, reversalVoucherId: { old: null, new: voucherId } },
    },
    tx
  );
}

export async function reverseWeeklyBonusPayment(
  companyId: number,
  paymentId: number,
  reversalDate: string,
  reason: string,
  actor: TargetBonusPaymentActor
) {
  if (!validId(companyId) || !validId(paymentId)) throw new HttpError(400, "Invalid payment");
  if (!isRealBonusDate(reversalDate)) throw new HttpError(400, "Choose a valid reversal date");
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 400)
    throw new HttpError(400, "Reversal reason is required (up to 400 characters)");
  if (!actor.userId) throw new HttpError(401, "Signed-in approver required");
  return db.transaction(async (tx) => {
    await lockCompany(tx, "productionBonus", companyId);
    const row = await lockedPaymentTx(tx, companyId, paymentId);
    if (!row) throw new HttpError(404, "Weekly payment not found for this company");
    if (row.status === "REVERSED")
      return { paymentId, reversed: true, replayed: true, voucherId: Number(row.reversalVoucherId) };
    if (row.status !== "POSTED") conflict("Weekly payment is not reversible in current state");
    if (reversalDate < String(row.paymentDate)) conflict("Reversal date cannot precede original payment");
    const narration = `Reversal of Production Targets weekly bonus #${paymentId}: ${reason.trim()}`;
    const amount = String(row.amount);
    const { voucher, replayed } = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Receipt",
      voucherDate: reversalDate,
      sourceModule: "FACTORY",
      description: narration,
      currency: "USD",
      source: { type: "factory-target-weekly-bonus-review", id: `${companyId}:${row.reviewId}`, revision: "reversed" },
      actor: { userId: actor.userId, username: actor.username, reason: "Weekly bonus payout reversal" },
      lines: [
        { ledgerAccountId: Number(row.cashAccountId), debit: amount, narration },
        { ledgerAccountId: Number(row.expenseAccountId), credit: amount, narration },
      ],
    });
    if (replayed) conflict("Reversal voucher exists without reversed claim; reconcile");
    await tx.execute(sql`
      UPDATE factory_target_bonus_weekly_payments
      SET status='REVERSED', reversal_voucher_id=${voucher.id},
        reversed_at=now(), reversed_by=${actor.userId}, reversal_reason=${reason.trim()}
      WHERE company_id=${companyId} AND id=${paymentId} AND status='POSTED'
    `);
    await recordReversalTx(tx, { companyId, paymentId, reversalDate, narration, row, voucherId: voucher.id, actor });
    return { paymentId, reversed: true, replayed: false, voucherId: voucher.id };
  });
}
