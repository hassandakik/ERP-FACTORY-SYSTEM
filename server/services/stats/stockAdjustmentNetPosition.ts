import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents } from "../../lib/money";

/** Owner-requested reporting start; historical stock and vouchers are unchanged. */
export const STOCK_ADJUSTMENT_REPORT_START = "2026-12-10";

/**
 * Signed stock movement evidence, not another asset or expense.
 * Stock In Hand already incorporates the movement through the stock sub-ledger
 * (periodic) or the inventory control account (perpetual). This is a flow memo
 * for What We Have, so it must never be added to assets a second time.
 */
export async function readStockAdjustmentNet(companyId: number, asOf: string): Promise<number> {
  if (asOf < STOCK_ADJUSTMENT_REPORT_START) return 0;
  const result = await db.execute(sql`
    WITH adjustment_values AS (
      SELECT CASE
        WHEN LOWER(BTRIM(a.adjustment_type)) = 'production' THEN 1
        WHEN LOWER(BTRIM(a.adjustment_type)) = 'consumption' THEN -1
        WHEN i.quantity > 0 THEN 1 ELSE -1 END
        * ABS(COALESCE(i.value_moved, i.total_amount, i.quantity * i.rate, 0)) AS value
      FROM stock_adjustment_vouchers a
      JOIN vouchers v ON v.id = a.voucher_id AND v.company_id = ${companyId}
      JOIN locations l ON l.id = a.location_id AND l.company_id = ${companyId}
      JOIN stock_adjustment_items i ON i.adjustment_id = a.id
      JOIN stock_items s ON s.id = i.stock_item_id AND s.company_id = ${companyId}
      WHERE v.optional = false AND v.deleted_at IS NULL AND l.deleted_at IS NULL
        AND i.quantity <> 0
        AND COALESCE(v.effective_date, v.voucher_date) >= ${STOCK_ADJUSTMENT_REPORT_START}::date
        AND COALESCE(v.effective_date, v.voucher_date) <= ${asOf}::date
      UNION ALL
      SELECT m.value_delta AS value
      FROM inventory_value_movements m
      JOIN locations l ON l.id = m.location_id AND l.company_id = ${companyId}
      JOIN stock_items s ON s.id = m.stock_item_id AND s.company_id = ${companyId}
      WHERE m.company_id = ${companyId} AND m.source_type = 'quick-adjust'
        AND l.deleted_at IS NULL
        AND m.movement_date >= ${STOCK_ADJUSTMENT_REPORT_START}::date
        AND m.movement_date <= ${asOf}::date
    )
    SELECT COALESCE(SUM(value), 0)::text AS value FROM adjustment_values
  `);
  const row = result.rows[0];
  if (!row) throw new Error("Stock adjustment movement evidence unavailable");
  return roundCents(String(row.value));
}
