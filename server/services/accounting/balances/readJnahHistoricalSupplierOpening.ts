import { sql, type SQL } from "drizzle-orm";
import { db } from "../../../db";
import { roundCents } from "../../../lib/money";

/** The Dec 1 repair moved an existing payable from the master opening into
 * posted vouchers. Prior snapshots must retain the audited opening until the
 * replacement postings enter the date range. */
export async function readJnahHistoricalSupplierOpening(
  companyId: number,
  asOf: string | null,
  readRows?: (query: SQL) => Promise<readonly { amount: string }[]>
): Promise<number> {
  if (companyId !== 17 || !asOf || asOf >= "2026-12-01") return 0;

  const query = sql`
    SELECT (purchase.total_amount + settlement.total_amount)::text AS amount
    FROM audit_log repair
    JOIN suppliers s ON s.company_id=repair.company_id AND s.id=repair.record_id
    JOIN vouchers purchase ON purchase.company_id=s.company_id
      AND purchase.id::text=repair.changes->'purchaseVoucher'->>'new'
    JOIN vouchers settlement ON settlement.company_id=s.company_id
      AND settlement.id::text=repair.changes->'settlementVoucher'->>'new'
    WHERE repair.company_id=${companyId} AND s.id=28 AND s.code='HMDBEI'
      AND repair.table_name='suppliers' AND repair.action='repair'
      AND repair.record_identifier='JNAH-17-SETTLEMENT-20261201'
      AND repair.changes->'openingBalance'->>'old'='43155.00'
      AND repair.changes->'openingBalance'->>'new'='0.00'
      AND s.opening_balance=0 AND s.opening_balance_side='Cr'
      AND purchase.voucher_type='Purchase' AND settlement.voucher_type='Journal'
      AND purchase.deleted_at IS NULL AND settlement.deleted_at IS NULL
      AND purchase.optional=false AND settlement.optional=false
      AND purchase.currency='USD' AND settlement.currency='USD'
      AND purchase.total_amount=42022.50 AND settlement.total_amount=1132.50
      AND COALESCE(purchase.effective_date,purchase.voucher_date)='2026-12-01'::date
      AND COALESCE(settlement.effective_date,settlement.voucher_date)='2026-12-01'::date
      AND NOT EXISTS (
        SELECT 1 FROM audit_log newer
        WHERE newer.company_id=repair.company_id AND newer.table_name='suppliers'
          AND newer.record_id=s.id AND newer.id>repair.id AND newer.changes ? 'openingBalance'
      )
  `;
  const rows = readRows ? await readRows(query) : (await db.execute<{ amount: string }>(query)).rows;
  return rows.length === 1 ? roundCents(rows[0].amount) : 0;
}
