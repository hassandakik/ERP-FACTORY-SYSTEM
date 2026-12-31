import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents } from "../../lib/money";

/**
 * Reviewed legacy Jnah case: PO 627 still points to a deleted invoice and its
 * supplier opening was substituted for that invoice. Verify the specific
 * audit evidence at read time; never infer that arbitrary openings are costs.
 * Return a signed, UNPOSTED explanation only, and stop displaying it if the
 * reviewed source changes or is repaired. No other-company read or write.
 */
export async function readJnahPendingSupplierOpening(companyId: number): Promise<number | null> {
  if (!companyHasRule(companyId, "jnah_supplier_history")) return null;
  const result = await db.execute(sql`
    SELECT (c.grand_total - s.opening_balance)::text AS difference
    FROM companies co
    JOIN suppliers s ON s.company_id=co.id AND s.id=28
    JOIN purchase_orders p ON p.company_id=co.id AND p.id=627 AND p.supplier_id=s.id
    JOIN containers c ON c.company_id=co.id AND c.id=p.container_id AND c.id=608
    JOIN vouchers v ON v.company_id=co.id AND v.id=p.voucher_id AND v.id=13198
    JOIN audit_log original ON original.company_id=co.id AND original.id=59340
    JOIN audit_log revision ON revision.company_id=co.id AND revision.id=65648
    JOIN audit_log latest ON latest.company_id=co.id AND latest.id=97402
    WHERE co.id=${companyId} AND co.code='JNAH' AND co.company_type='erp' AND co.base_currency='USD'
      AND s.code='HMDBEI' AND s.deleted_at IS NULL AND s.opening_balance_side='Cr'
      AND s.opening_balance_base_amount IS NULL AND s.opening_balance_native_amount IS NULL
      AND s.opening_balance_currency IS NULL AND s.ledger_account_id IS NULL
      AND p.po_number='PO-2024-315' AND p.currency='USD'
      AND c.container_number='INVOICE-2' AND c.deleted_at IS NULL AND c.status='OFFLOADED'
      AND v.voucher_type='Purchase' AND v.deleted_at IS NOT NULL AND v.optional=false AND v.currency='USD'
      AND original.table_name='suppliers' AND original.action='update' AND original.record_id=s.id
      AND original.changes->'openingBalance'->>'old'='0.00'
      AND original.changes->'openingBalance'->>'new'=v.total_amount::text
      AND revision.table_name='suppliers' AND revision.action='update' AND revision.record_id=s.id
      AND revision.changes->'openingBalance'->>'new'=c.grand_total::text
      AND latest.table_name='suppliers' AND latest.action='update' AND latest.record_id=s.id
      AND latest.changes->'openingBalance'->>'new'=s.opening_balance::text
      AND NOT EXISTS (
        SELECT 1 FROM audit_log newer
        WHERE newer.company_id=co.id AND newer.table_name='suppliers' AND newer.record_id=s.id
          AND newer.id>latest.id AND newer.changes ? 'openingBalance'
      )
      AND NOT EXISTS (
        SELECT 1 FROM voucher_entries e
        JOIN vouchers posted ON posted.id=e.voucher_id AND posted.company_id=co.id
        JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=co.id
        WHERE posted.deleted_at IS NULL AND posted.optional=false AND a.code='SUPPLIER_SETTLEMENT_VARIANCE'
          AND (e.debit_amount<>0 OR e.credit_amount<>0)
      )
  `);
  const row = result.rows[0];
  return row ? roundCents(String(row.difference)) : null;
}
