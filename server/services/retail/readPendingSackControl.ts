/** Pending stock is an asset even before item registration/submission.
 * Compare the pending ledger to independently recorded, still-open receipts.
 * This is a diagnostic, not an adjusting journal. */
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";

export async function readPendingSackControl(executor: DatabaseOrTransaction, companyId: number) {
  const result = await executor.execute(sql`
  WITH pending AS (
    SELECT id,metadata FROM retail_stock_operations
      WHERE company_id=${companyId} AND (
        (operation_type='pending_sack' AND metadata->>'status'='pending') OR
        (operation_type='sack_intake_draft' AND metadata->>'status'='awaiting_receipt' AND metadata->>'accountingStatus'='posted'))
  ), asset AS (
    SELECT id,opening_balance,opening_balance_side FROM ledger_accounts
      WHERE company_id=${companyId} AND code='RETAIL-PENDING-SACK'
  )
  SELECT COUNT(*)::int AS "pendingSacks",
    COALESCE(SUM(ROUND((metadata->>'baseTotal')::numeric,2)),0)::text AS expected,
    COUNT(*) FILTER(WHERE metadata->>'baseTotal' IS NULL OR (metadata->>'baseTotal')::numeric<0
      OR ((metadata->>'baseTotal')::numeric>0 AND (
        metadata->>'pendingAccountId' IS NULL OR NOT EXISTS (
          SELECT 1 FROM asset WHERE asset.id::text=pending.metadata->>'pendingAccountId')
        OR NOT EXISTS (
          SELECT 1 FROM accounting_posting_requests apr JOIN vouchers v ON v.id=apr.voucher_id
          WHERE apr.company_id=${companyId} AND v.company_id=${companyId}
            AND apr.source_type='retail-pending-sack' AND apr.source_id=pending.id::text
            AND v.id::text=pending.metadata->>'voucherId' AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false)
            AND NOT EXISTS (SELECT 1 FROM vouchers reversal WHERE reversal.company_id=v.company_id
              AND reversal.reversal_of_voucher_id=v.id AND reversal.deleted_at IS NULL)
        )
      )))::int AS "invalidReceipts",
    (SELECT COALESCE(SUM(CASE WHEN opening_balance_side='Cr' THEN -opening_balance ELSE opening_balance END),0)
       FROM asset)::text AS opening,
    (SELECT COALESCE(SUM(ve.debit_amount-ve.credit_amount),0)
       FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
       JOIN asset ON asset.id=ve.ledger_account_id
       WHERE v.company_id=${companyId} AND ve.company_id=${companyId}
         AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false))::text AS movements
  FROM pending
 `);
  const row = result.rows[0] as
    { pendingSacks: number; invalidReceipts: number; expected: string; opening: string; movements: string } | undefined;
  if (!row) throw Error("Pending sack accounting snapshot missing");
  const ledger = new MoneyDecimal(row.opening).plus(row.movements).toDecimalPlaces(2);
  const expected = new MoneyDecimal(row.expected).toDecimalPlaces(2);
  const difference = ledger.minus(expected);
  return {
    pendingSacks: row.pendingSacks,
    invalidReceipts: row.invalidReceipts,
    expected: expected.toFixed(2),
    ledger: ledger.toFixed(2),
    difference: difference.toFixed(2),
    reconciled: row.invalidReceipts === 0 && difference.isZero(),
  };
}
