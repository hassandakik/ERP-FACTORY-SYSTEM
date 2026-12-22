import { pool } from "../../../db";
import { type AggregateRow, type CashBankAttribution } from "./cashBankRevaluationServiceHelpers";

export const UNRESOLVED_BUCKET = "__UNRESOLVED_LEGACY__";

export async function loadAggregates(
  companyId: number,
  accountKind: "ledger" | "bank",
  accountIds: number[],
  attribution: CashBankAttribution
): Promise<AggregateRow[]> {
  if (accountIds.length === 0) return [];
  const accountColumn = accountKind === "ledger" ? "ve.ledger_account_id" : "ve.bank_account_id";
  // Engine attribution: a line naming a ledger account belongs to the ledger account.
  const bankOnly = accountKind === "bank" && attribution === "engine" ? "AND ve.ledger_account_id IS NULL" : "";

  const result = await pool.query<AggregateRow>(
    `WITH classified AS (
       SELECT
         ${accountColumn} AS account_id,
         CASE
           WHEN ve.transaction_currency IS NOT NULL
             AND ve.transaction_debit_amount IS NOT NULL
             AND ve.transaction_credit_amount IS NOT NULL
             AND ve.base_debit_amount IS NOT NULL
             AND ve.base_credit_amount IS NOT NULL
             THEN CASE WHEN UPPER(ve.transaction_currency) = 'XOF' THEN 'CFA' ELSE UPPER(ve.transaction_currency) END
           WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD'
             THEN 'USD'
           ELSE '${UNRESOLVED_BUCKET}'
         END AS entry_currency,
         CASE
           WHEN ve.transaction_currency IS NOT NULL
             AND ve.transaction_debit_amount IS NOT NULL
             AND ve.transaction_credit_amount IS NOT NULL
             AND ve.base_debit_amount IS NOT NULL
             AND ve.base_credit_amount IS NOT NULL
             THEN ve.transaction_debit_amount::numeric
           WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD'
             THEN COALESCE(ve.debit_amount, 0)::numeric
           ELSE 0::numeric
         END AS native_debit,
         CASE
           WHEN ve.transaction_currency IS NOT NULL
             AND ve.transaction_debit_amount IS NOT NULL
             AND ve.transaction_credit_amount IS NOT NULL
             AND ve.base_debit_amount IS NOT NULL
             AND ve.base_credit_amount IS NOT NULL
             THEN ve.transaction_credit_amount::numeric
           WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD'
             THEN COALESCE(ve.credit_amount, 0)::numeric
           ELSE 0::numeric
         END AS native_credit,
         CASE
           WHEN ve.base_debit_amount IS NOT NULL THEN ve.base_debit_amount::numeric
           WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN COALESCE(ve.debit_amount, 0)::numeric
           ELSE 0::numeric
         END AS hist_base_debit,
         CASE
           WHEN ve.base_credit_amount IS NOT NULL THEN ve.base_credit_amount::numeric
           WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN COALESCE(ve.credit_amount, 0)::numeric
           ELSE 0::numeric
         END AS hist_base_credit,
         CASE
           WHEN ve.base_debit_amount IS NULL
             AND ve.base_credit_amount IS NULL
             AND COALESCE(UPPER(v.currency), 'USD') <> 'USD'
             THEN 1 ELSE 0
         END AS unresolved,
         CASE
           WHEN ve.base_debit_amount IS NULL
             AND ve.base_credit_amount IS NULL
             AND COALESCE(UPPER(v.currency), 'USD') <> 'USD'
             THEN COALESCE(ve.debit_amount, 0)::numeric - COALESCE(ve.credit_amount, 0)::numeric
           ELSE 0::numeric
         END AS unresolved_raw_net
       FROM voucher_entries ve
       JOIN vouchers v ON v.id = ve.voucher_id
       WHERE v.company_id = $1
         AND v.optional = false
         AND v.deleted_at IS NULL
         AND ${accountColumn} = ANY($2::int[])
         ${bankOnly}
     )
     SELECT
       account_id::text,
       entry_currency,
       COALESCE(SUM(native_debit), 0)::text AS native_debit,
       COALESCE(SUM(native_credit), 0)::text AS native_credit,
       COALESCE(SUM(hist_base_debit), 0)::text AS hist_base_debit,
       COALESCE(SUM(hist_base_credit), 0)::text AS hist_base_credit,
       COALESCE(SUM(unresolved), 0)::text AS unresolved_count,
       COALESCE(SUM(unresolved_raw_net), 0)::text AS unresolved_raw_net
     FROM classified
     GROUP BY account_id, entry_currency`,
    [companyId, accountIds]
  );
  return result.rows;
}
