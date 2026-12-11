import { sql } from "drizzle-orm";
import { db } from "../../db";

/** Ledger half of the Mali comparison. The report supplies stock and sales for the same dates.
 * Keep historical voucher imbalances visible in the basis; never post them as adjustments.
 * Cash, loan and customer balances in Net Position are rounded per account.
 */
export async function readMaliNetPositionBasis(companyId: number, toDate?: string | null) {
  const result = await db.execute<{ basis: string }>(sql`
WITH posted AS MATERIALIZED (
 SELECT e.ledger_account_id, COALESCE(e.base_debit_amount,e.debit_amount,0) - COALESCE(e.base_credit_amount,e.credit_amount,0) AS net
 FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
 WHERE v.company_id=${companyId} AND NOT v.optional AND v.deleted_at IS NULL ${toDate ? sql`AND COALESCE(v.effective_date,v.voucher_date)<=${toDate}::date` : sql``}
), balances AS (
 SELECT l.code,l.account_type,SUM(p.net) net
 FROM posted p JOIN ledger_accounts l ON l.company_id=${companyId} AND l.id=p.ledger_account_id
 GROUP BY l.id
)
SELECT COALESCE((SELECT SUM(CASE WHEN opening_balance_side='Cr' THEN -opening_balance ELSE opening_balance END)
 FROM ledger_accounts WHERE company_id=${companyId} AND deleted_at IS NULL AND code IN ('CAS','HADCRD')),0)
 + COALESCE((SELECT SUM(CASE WHEN opening_balance_side='Dr' THEN opening_balance ELSE -opening_balance END)
 FROM suppliers WHERE company_id=${companyId} AND deleted_at IS NULL),0)
 + COALESCE((SELECT SUM(CASE WHEN opening_balance_side='Cr' THEN -opening_balance ELSE opening_balance END)
 FROM customers WHERE company_id=${companyId} AND deleted_at IS NULL),0)
 + COALESCE((SELECT SUM(net) FROM posted),0)
 - COALESCE((SELECT SUM(net) FROM balances WHERE code IN ('SUP-CUTOVER-13','PURCHASES','DUTIES','COGS','INVENTORY','PRODUCTION_ADJUSTMENT','CONSUMPTION_EXPENSE','STOCK_ADJUSTMENT','SALES_REV','SALES-RETURNS')),0)
 + COALESCE((SELECT SUM(ROUND(net,2)-net) FROM balances WHERE lower(account_type) IN ('cash','bank','loans') OR code LIKE 'CUST-CUST%'),0) AS basis
  `);
  return Number(result.rows[0].basis);
}
