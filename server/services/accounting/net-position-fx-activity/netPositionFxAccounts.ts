/** Company-scoped directory of recorded FX evidence, independent of history limits.
 * A listed account is not necessarily open or eligible for unrealized revaluation.
 */
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

export interface FxAccountEvidence {
  sourceKey: string;
  label: string;
  currencies: string[];
}

// Match the voucher timeline's ownership precedence. Never match by name.
export function fxVoucherSourceKey(factory: boolean) {
  return sql`CASE
    WHEN cx.id IS NOT NULL THEN 'customer:' || cx.id::text
    WHEN ve.ledger_account_id IS NOT NULL THEN 'ledger:' || ve.ledger_account_id::text
    WHEN ve.bank_account_id IS NOT NULL THEN 'bank:' || ve.bank_account_id::text
    WHEN ${factory ? sql`ve.factory_supplier_id` : sql`ve.supplier_id`} IS NOT NULL
      THEN 'supplier:' || ${factory ? sql`ve.factory_supplier_id` : sql`ve.supplier_id`}::text
    WHEN ve.customer_id IS NOT NULL THEN 'customer:' || ve.customer_id::text
    ELSE NULL END`;
}

export async function loadNetPositionFxAccounts(companyId: number, factory: boolean, to: string | null): Promise<FxAccountEvidence[]> {
  const supplierEvidence = factory ? sql`
    UNION ALL SELECT 'supplier:' || fc.supplier_id::text, fc.currency_code
      FROM factory_containers fc WHERE fc.company_id = ${companyId} AND fc.deleted_at IS NULL
      ${to ? sql`AND fc.created_at::date <= ${to}::date` : sql``}
    UNION ALL SELECT 'supplier:' || p.supplier_id::text, p.currency_code
      FROM factory_supplier_payments p WHERE p.company_id = ${companyId}
      ${to ? sql`AND p.date <= ${to}` : sql``}
    UNION ALL SELECT 'supplier:' || t.from_supplier_id::text, t.from_currency_code
      FROM factory_supplier_fx_transfers t WHERE t.company_id = ${companyId}
      ${to ? sql`AND t.date <= ${to}` : sql``}
  ` : sql``;
  const supplierMasters = factory
    ? sql`SELECT 'supplier:' || id::text, 'Supplier: ' || name FROM factory_suppliers WHERE company_id = ${companyId}`
    : sql`SELECT 'supplier:' || id::text, 'Supplier: ' || legal_name FROM suppliers WHERE company_id = ${companyId}`;
  const result = await db.execute(sql`
    WITH evidence(source_key, currency) AS (
      SELECT ${fxVoucherSourceKey(factory)}, COALESCE(NULLIF(TRIM(ve.transaction_currency), ''), v.currency, 'USD')
        FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
        LEFT JOIN LATERAL (
          SELECT customer.id FROM customers customer
          WHERE customer.company_id = v.company_id AND customer.ledger_account_id = ve.ledger_account_id
          ORDER BY customer.id LIMIT 1
        ) cx ON TRUE
        WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL AND v.optional = false
        ${to ? sql`AND COALESCE(v.effective_date, v.voucher_date) <= ${to}::date` : sql``}
      UNION ALL SELECT COALESCE('customer:' || cx.id::text, 'ledger:' || la.id::text), la.opening_balance_currency
        FROM ledger_accounts la LEFT JOIN LATERAL (
          SELECT customer.id FROM customers customer
          WHERE customer.company_id = la.company_id AND customer.ledger_account_id = la.id ORDER BY customer.id LIMIT 1
        ) cx ON TRUE WHERE la.company_id = ${companyId}
        ${to ? sql`AND la.created_at::date <= ${to}::date` : sql``}
      UNION ALL SELECT 'bank:' || id::text, opening_balance_currency FROM bank_accounts WHERE company_id = ${companyId}
        ${to ? sql`AND created_at::date <= ${to}::date` : sql``}
      UNION ALL SELECT 'customer:' || id::text, opening_balance_currency FROM customers WHERE company_id = ${companyId}
        ${to ? sql`AND created_at::date <= ${to}::date` : sql``}
      ${supplierEvidence}
    ), masters(source_key, label) AS (
      SELECT 'ledger:' || id::text, 'Account: ' || name FROM ledger_accounts WHERE company_id = ${companyId}
      UNION ALL SELECT 'bank:' || id::text, 'Bank: ' || name FROM bank_accounts WHERE company_id = ${companyId}
      UNION ALL SELECT 'customer:' || id::text, 'Customer: ' || legal_name FROM customers WHERE company_id = ${companyId}
      UNION ALL ${supplierMasters}
    )
    SELECT m.source_key, m.label, array_agg(DISTINCT UPPER(TRIM(e.currency))) AS currencies
      FROM evidence e JOIN masters m ON m.source_key = e.source_key
      WHERE NULLIF(TRIM(e.currency), '') IS NOT NULL AND UPPER(TRIM(e.currency)) <> 'USD'
      GROUP BY m.source_key, m.label ORDER BY m.label, m.source_key
  `);
  return resultRows(result).map((row) => ({
    sourceKey: String(row.source_key),
    label: String(row.label),
    currencies: Array.isArray(row.currencies) ? row.currencies.map(String).sort() : [],
  }));
}
