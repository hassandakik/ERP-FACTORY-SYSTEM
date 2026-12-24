/**
 * The balance reads as they were before they summed voucher lines per target
 * first: every line is attributed on its own, then the lines are added up.
 * Kept as the reference the faster statements are compared with. Parameters:
 * $1 company, $2 inclusive end date or null, $3 start date or null.
 */
import type { PoolClient } from "pg";

export type ReferenceRow = Record<string, unknown>;

/** ledgerBalanceEngine loadLines, every row kind. */
export async function readPerLineBalanceRows(client: PoolClient, params: unknown[]): Promise<ReferenceRow[]> {
  const result = await client.query<ReferenceRow>(
    `
    WITH customer_links AS (
      SELECT link_c.ledger_account_id, link_c.id AS customer_id
        FROM customers link_c
        JOIN ledger_accounts link_la ON link_la.id = link_c.ledger_account_id AND link_la.company_id = link_c.company_id
       WHERE link_c.company_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM customers link_c2
            WHERE link_c2.company_id = link_c.company_id AND link_c2.ledger_account_id = link_c.ledger_account_id
              AND link_c2.id < link_c.id
         )
    ),
    posted AS (
      SELECT ve.ledger_account_id, ve.bank_account_id, ve.fixed_asset_id, ve.supplier_id, ve.employee_id,
             ve.factory_supplier_id, ve.customer_id,
             COALESCE(ve.debit_amount, 0) - COALESCE(ve.credit_amount, 0) AS net,
             COALESCE(ve.base_debit_amount, ve.debit_amount, 0) - COALESCE(ve.base_credit_amount, ve.credit_amount, 0)
               AS base_net,
             COALESCE(v.effective_date, v.voucher_date) AS booked_on
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id
       WHERE v.company_id = $1 AND v.deleted_at IS NULL AND v.optional = false
         AND ($2::date IS NULL OR COALESCE(v.effective_date, v.voucher_date) <= $2::date)
    ), attributed AS (
      SELECT
        CASE
          WHEN p.ledger_account_id IS NOT NULL AND la.id IS NULL THEN 'missingAccount'
          WHEN p.ledger_account_id IS NOT NULL AND cl.customer_id IS NOT NULL THEN 'customer'
          WHEN p.ledger_account_id IS NOT NULL THEN 'ledger'
          WHEN p.bank_account_id IS NOT NULL THEN 'bank'
          WHEN p.fixed_asset_id IS NOT NULL THEN 'fixedAsset'
          WHEN p.supplier_id IS NOT NULL THEN 'supplier'
          WHEN p.employee_id IS NOT NULL THEN 'employee'
          WHEN p.factory_supplier_id IS NOT NULL THEN 'factorySupplier'
          WHEN p.customer_id IS NOT NULL AND p.ledger_account_id IS NULL AND p.bank_account_id IS NULL AND p.fixed_asset_id IS NULL AND p.supplier_id IS NULL AND p.employee_id IS NULL AND p.factory_supplier_id IS NULL THEN 'customer'
          ELSE 'unassigned'
        END AS kind,
        CASE
          WHEN cl.customer_id IS NOT NULL THEN cl.customer_id
          ELSE COALESCE(p.ledger_account_id, p.bank_account_id, p.fixed_asset_id, p.supplier_id, p.employee_id,
                        p.factory_supplier_id, p.customer_id)
        END AS target_id,
        p.net, p.base_net, p.booked_on
      FROM posted p
      LEFT JOIN ledger_accounts la ON la.id = p.ledger_account_id AND la.company_id = $1
      LEFT JOIN customer_links cl ON cl.ledger_account_id = la.id
    )
    SELECT a.kind, a.target_id,
           COALESCE(SUM(a.net) FILTER (WHERE a.booked_on < $3::date), 0)::text AS carried,
           COALESCE(SUM(GREATEST(a.net, 0)) FILTER (WHERE $3::date IS NULL OR a.booked_on >= $3::date), 0)::text AS period_debit,
           COALESCE(SUM(GREATEST(-a.net, 0)) FILTER (WHERE $3::date IS NULL OR a.booked_on >= $3::date), 0)::text AS period_credit,
           COALESCE(SUM(a.base_net), 0)::text AS base_movement
      FROM attributed a
     GROUP BY a.kind, a.target_id
`,
    params
  );
  return result.rows;
}

/** monetaryFxValuationService loadNativeMovements, without the manual-book flag. */
export async function readPerLineNativeMovements(client: PoolClient, params: unknown[]): Promise<ReferenceRow[]> {
  const result = await client.query<ReferenceRow>(
    `
    WITH customer_links AS (
      SELECT link_c.ledger_account_id, link_c.id AS customer_id
        FROM customers link_c
        JOIN ledger_accounts link_la ON link_la.id = link_c.ledger_account_id AND link_la.company_id = link_c.company_id
       WHERE link_c.company_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM customers link_c2
            WHERE link_c2.company_id = link_c.company_id AND link_c2.ledger_account_id = link_c.ledger_account_id
              AND link_c2.id < link_c.id
         )
    ),
    posted AS (
      SELECT ve.ledger_account_id, ve.bank_account_id, ve.fixed_asset_id,
             ve.supplier_id, ve.employee_id, ve.factory_supplier_id, ve.customer_id,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN CASE WHEN UPPER(TRIM(ve.transaction_currency)) = 'XOF'
                           THEN 'CFA' ELSE UPPER(TRIM(ve.transaction_currency)) END
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN 'USD'
               ELSE '__UNRESOLVED__'
             END AS entry_currency,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                 AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                 AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN ve.transaction_debit_amount::numeric - ve.transaction_credit_amount::numeric
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN COALESCE(ve.debit_amount, 0)::numeric - COALESCE(ve.credit_amount, 0)::numeric
               ELSE 0::numeric
             END AS native_net,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                 AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                 AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN ve.base_debit_amount::numeric - ve.base_credit_amount::numeric
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN COALESCE(ve.base_debit_amount,ve.debit_amount,0)::numeric -
                      COALESCE(ve.base_credit_amount,ve.credit_amount,0)::numeric
               ELSE 0::numeric
             END AS historical_base_net,
             COALESCE(ve.debit_amount, 0)::numeric - COALESCE(ve.credit_amount, 0)::numeric AS posted_net
        FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
       WHERE v.company_id = $1 AND v.optional = false AND v.deleted_at IS NULL
         AND COALESCE(v.effective_date,v.voucher_date) <= $2::date
    ),
    attributed AS (
      SELECT
        CASE
          WHEN p.ledger_account_id IS NOT NULL AND la.id IS NULL THEN 'missingAccount'
          WHEN p.ledger_account_id IS NOT NULL AND cl.customer_id IS NOT NULL THEN 'customer'
          WHEN p.ledger_account_id IS NOT NULL THEN 'ledger'
          WHEN p.bank_account_id IS NOT NULL THEN 'bank'
          WHEN p.fixed_asset_id IS NOT NULL THEN 'fixedAsset'
          WHEN p.supplier_id IS NOT NULL THEN 'supplier'
          WHEN p.employee_id IS NOT NULL THEN 'employee'
          WHEN p.factory_supplier_id IS NOT NULL THEN 'factorySupplier'
          WHEN p.customer_id IS NOT NULL AND p.ledger_account_id IS NULL AND p.bank_account_id IS NULL AND p.fixed_asset_id IS NULL AND p.supplier_id IS NULL AND p.employee_id IS NULL AND p.factory_supplier_id IS NULL THEN 'customer'
          ELSE 'unassigned'
        END AS kind,
        CASE WHEN cl.customer_id IS NOT NULL THEN cl.customer_id
             ELSE COALESCE(p.ledger_account_id,p.bank_account_id,p.fixed_asset_id,
                           p.supplier_id,p.employee_id,p.factory_supplier_id,p.customer_id)
        END AS target_id,
        p.entry_currency, p.native_net, p.historical_base_net, p.posted_net
      FROM posted p
      LEFT JOIN ledger_accounts la ON la.id = p.ledger_account_id AND la.company_id = $1
      LEFT JOIN customer_links cl ON cl.ledger_account_id = la.id
    )
    SELECT kind, target_id, entry_currency,
           SUM(native_net)::text AS native_net,
           SUM(historical_base_net)::text AS historical_base_net,
           SUM(posted_net)::text AS posted_net,
           COUNT(*) FILTER (WHERE entry_currency = '__UNRESOLVED__')::text AS unresolved_count
    FROM attributed
    WHERE kind IN ('ledger', 'bank', 'customer') AND target_id IS NOT NULL
    GROUP BY kind, target_id, entry_currency
`,
    params
  );
  return result.rows;
}

/** getNetPositionCurrencySummary's statement. */
export async function readPerLineCurrencySummary(client: PoolClient, params: unknown[]): Promise<ReferenceRow[]> {
  const result = await client.query<ReferenceRow>(
    `
    SELECT
       CASE
         WHEN ve.base_debit_amount IS NOT NULL
           AND ve.base_credit_amount IS NOT NULL
           AND ve.transaction_currency IS NOT NULL
           THEN UPPER(ve.transaction_currency)
         WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN 'USD'
         ELSE '__UNRESOLVED_LEGACY__'
       END AS currency,
       SUM(CASE
         WHEN ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
           THEN COALESCE(ve.transaction_debit_amount, ve.debit_amount)::numeric
         WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN ve.debit_amount::numeric
         ELSE 0 END)::text AS native_debit,
       SUM(CASE
         WHEN ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
           THEN COALESCE(ve.transaction_credit_amount, ve.credit_amount)::numeric
         WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN ve.credit_amount::numeric
         ELSE 0 END)::text AS native_credit,
       SUM(CASE
         WHEN ve.base_debit_amount IS NOT NULL THEN ve.base_debit_amount::numeric
         WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN ve.debit_amount::numeric
         ELSE 0 END)::text AS base_debit,
       SUM(CASE
         WHEN ve.base_credit_amount IS NOT NULL THEN ve.base_credit_amount::numeric
         WHEN COALESCE(UPPER(v.currency), 'USD') = 'USD' THEN ve.credit_amount::numeric
         ELSE 0 END)::text AS base_credit,
       SUM(CASE
         WHEN ve.base_debit_amount IS NULL AND ve.base_credit_amount IS NULL
           AND COALESCE(UPPER(v.currency), 'USD') <> 'USD' THEN 1 ELSE 0 END)::text AS unresolved_count,
       SUM(CASE
         WHEN ve.base_debit_amount IS NULL AND ve.base_credit_amount IS NULL
           AND COALESCE(UPPER(v.currency), 'USD') <> 'USD'
           THEN (ve.debit_amount::numeric - ve.credit_amount::numeric)
         ELSE 0 END)::text AS unresolved_raw_net
     FROM voucher_entries ve
     JOIN vouchers v ON v.id = ve.voucher_id
     WHERE v.company_id = $1
       AND v.optional = false
       AND v.deleted_at IS NULL
       AND ($2::date IS NULL OR v.voucher_date <= $2::date)
     GROUP BY 1
`,
    params
  );
  return result.rows;
}
