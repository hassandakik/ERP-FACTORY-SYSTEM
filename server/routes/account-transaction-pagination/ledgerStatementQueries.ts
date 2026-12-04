/** A ledger statement groups all matching lines of a voucher into one displayed row. */
export function ledgerStatementCte(baseFrom: string): string {
  return `filtered AS (
    SELECT
      v.id AS "voucherId",
      MIN(ve.id) AS "entryId",
      COALESCE(SUM(ve.debit_amount::numeric), 0)::text AS "debitAmount",
      COALESCE(SUM(ve.credit_amount::numeric), 0)::text AS "creditAmount",
      COALESCE(SUM(ve.transaction_debit_amount::numeric), 0)::text AS "transactionDebitAmount",
      COALESCE(SUM(ve.transaction_credit_amount::numeric), 0)::text AS "transactionCreditAmount",
      CASE WHEN COUNT(ve.base_debit_amount) = COUNT(ve.id)
        THEN COALESCE(SUM(ve.base_debit_amount::numeric), 0)::text END AS "baseDebitAmount",
      CASE WHEN COUNT(ve.base_credit_amount) = COUNT(ve.id)
        THEN COALESCE(SUM(ve.base_credit_amount::numeric), 0)::text END AS "baseCreditAmount",
      MAX(ve.transaction_currency) AS "transactionCurrency",
      MAX(ve.historical_exchange_rate) AS "historicalExchangeRate",
      MAX(ve.rate_convention) AS "rateConvention",
      STRING_AGG(DISTINCT NULLIF(TRIM(ve.narration), ''), ' | ') AS narration,
      v.voucher_number AS "voucherNumber",
      v.voucher_type AS "voucherType",
      COALESCE(v.effective_date::date, v.voucher_date::date)::text AS "voucherDate",
      v.description AS "voucherDescription",
      v.company_id AS "companyId",
      v.created_at::text AS "createdAt",
      v.currency,
      COALESCE(v.effective_date::date, v.voucher_date::date) AS sort_date,
      v.id AS sort_id
    ${baseFrom}
    GROUP BY
      v.id,
      v.voucher_number,
      v.voucher_type,
      v.voucher_date,
      v.effective_date,
      v.description,
      v.currency,
      v.company_id,
      v.created_at
  )`;
}

/**
 * Choose the visible vouchers before grouping currency amounts and narration.
 * A voucher may touch several accounts. Keep the ledger predicate on both reads.
 */
export function ledgerStatementChunk(
  baseFrom: string,
  ledgerMatch: string,
  cursorCondition: string,
  limitParam: string
): string {
  const fromPage = `FROM page
    JOIN vouchers v ON v.id = page.sort_id
    JOIN voucher_entries ve ON ve.voucher_id = v.id
    WHERE ${ledgerMatch}`;
  return `WITH eligible AS (
      SELECT DISTINCT COALESCE(v.effective_date::date, v.voucher_date::date) AS sort_date, v.id AS sort_id
      ${baseFrom}
    ), page AS (
      SELECT sort_id FROM eligible WHERE ${cursorCondition}
      ORDER BY sort_date, sort_id LIMIT ${limitParam}
    ), ${ledgerStatementCte(fromPage)}
    SELECT * FROM filtered ORDER BY sort_date, sort_id`;
}
