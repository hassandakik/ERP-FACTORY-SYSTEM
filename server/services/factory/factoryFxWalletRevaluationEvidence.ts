import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import {
  netPositionKnownTransactionThrough,
  netPositionRecordedThrough,
  netPositionVoucherEntryKnown,
} from "./netPositionAsOf";
import { FACTORY_WALLET_REVALUATION_SOURCE, type WalletRevaluationRecord } from "./factory-fx-wallet-revaluation-plan/factoryFxWalletRevaluationPlan";
import { FACTORY_FX_CUTOFF_MISMATCH } from "./factory-fx-wallet-revaluation-plan/factoryFxWalletRevaluationMessages";

/**
 * Only a recognized source-owned journal with a native-zero EUR target
 * line may be removed from the native reconciliation basis. Ordinary manual
 * USD journals and unrecognized base-only entries continue to cause drift.
 */
export async function loadFactoryWalletRevaluations(
  executor: DatabaseOrTransaction,
  wallet: { id: number; companyId: number; ledgerAccountId: number },
  asOf: string,
  knownAt?: FactoryNetPositionAsOf
): Promise<WalletRevaluationRecord[]> {
  if (knownAt?.isHistorical && knownAt.asOf !== asOf) throw new Error(FACTORY_FX_CUTOFF_MISMATCH);
  const bookedOn = sql`COALESCE(v.effective_date, v.voucher_date)`;
  const result = await executor.execute(sql`
    SELECT v.id AS "voucherId", ${bookedOn}::text AS date,
      SUM(ve.debit_amount - ve.credit_amount)::text AS "adjustmentUsd"
    FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
    WHERE v.company_id = ${wallet.companyId} AND v.voucher_type = 'Journal' AND v.optional = false
      AND ve.ledger_account_id = ${wallet.ledgerAccountId}
      AND ve.rate_convention = 'BASE_ONLY_REVALUATION' AND ve.transaction_currency = 'EUR'
      AND ve.transaction_debit_amount = 0 AND ve.transaction_credit_amount = 0
      AND ve.base_debit_amount = ve.debit_amount AND ve.base_credit_amount = ve.credit_amount
      AND ${bookedOn} <= ${asOf}::date
      AND EXISTS (
        SELECT 1 FROM accounting_posting_requests p
        WHERE p.company_id = v.company_id AND p.voucher_id = v.id
          AND p.source_type = ${FACTORY_WALLET_REVALUATION_SOURCE}
          AND p.source_id = ${String(wallet.id)} || ':' || ${bookedOn}::text
      )
      ${
        knownAt?.isHistorical
          ? sql`AND ${netPositionKnownTransactionThrough(bookedOn, sql`v.created_at`, knownAt, "utc-naive-timestamp")}
                AND ${netPositionVoucherEntryKnown(sql`ve.created_at`, sql`ve.voucher_id`, knownAt)}
                AND (v.deleted_at IS NULL OR NOT ${netPositionRecordedThrough(sql`v.deleted_at`, knownAt, "utc-naive-timestamp")})`
          : sql`AND v.deleted_at IS NULL`
      }
    GROUP BY v.id, ${bookedOn}
    ORDER BY ${bookedOn}, v.id
  `);
  return result.rows.map((row) => ({
    voucherId: Number(row.voucherId),
    date: String(row.date).slice(0, 10),
    adjustmentUsd: toMoney(String(row.adjustmentUsd)).toFixed(2),
  }));
}
