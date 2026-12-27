import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents, toMoney } from "../../lib/money";

/** Shared by Net Position and management expense analytics. The posted CTE
 * must contain only the active company and the requested period.
 * Do not count the inventory control mirror as another expense.
 */
export function stockMixingCtes(companyId: number) {
  return sql`
    mixed AS (
      SELECT id FROM posted WHERE lower(btrim(voucher_type)) = 'mixed'
    ), movement AS (
      SELECT v.id, COUNT(i.id)::int AS line_count,
             COUNT(i.id) FILTER (WHERE i.value_moved IS NULL)::int AS legacy_count,
             COALESCE(SUM(CASE WHEN i.quantity > 0
               THEN ABS(COALESCE(i.value_moved, i.total_amount))
               ELSE -ABS(COALESCE(i.value_moved, i.total_amount)) END), 0) AS value
      FROM mixed v
      LEFT JOIN stock_adjustment_vouchers a ON a.voucher_id = v.id AND lower(btrim(a.adjustment_type)) = 'mixed'
      LEFT JOIN locations l ON l.id = a.location_id AND l.company_id = ${companyId}
      LEFT JOIN stock_adjustment_items i ON i.adjustment_id = a.id AND l.id IS NOT NULL
        AND EXISTS (SELECT 1 FROM stock_items s WHERE s.id = i.stock_item_id AND s.company_id = ${companyId})
      GROUP BY v.id
    ), booked AS (
      SELECT v.id,
             COALESCE(SUM(COALESCE(e.base_credit_amount, e.credit_amount) -
                          COALESCE(e.base_debit_amount, e.debit_amount)), 0) AS value
      FROM mixed v
      JOIN voucher_entries e ON e.voucher_id = v.id
      JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.company_id = ${companyId}
      WHERE upper(btrim(a.code)) IN ('STOCK_ADJUSTMENT','PRODUCTION_ADJUSTMENT','CONSUMPTION_EXPENSE')
      GROUP BY v.id
    ), mixing AS (
      SELECT COUNT(*)::int AS voucher_count,
             COALESCE(SUM(m.legacy_count), 0)::int AS legacy_count,
             COUNT(*) FILTER (WHERE m.line_count = 0)::int AS missing_count,
             COALESCE(SUM(CASE WHEN m.line_count = 0 THEN COALESCE(b.value, 0) ELSE m.value END), 0) AS value,
             COALESCE(SUM(b.value), 0) AS posted_value
      FROM movement m LEFT JOIN booked b ON b.id = m.id
    )
  `;
}

export interface StockMixingPeriod {
  /** Positive = loss (expense), negative = gain (expense reduction). */
  netExpense: number;
  postedNetExpense: number;
  voucherCount: number;
  legacyLineCount: number;
  missingDocumentCount: number;
}

export async function readStockMixingPeriod(
  companyId: number,
  startDate: string | null,
  endDate: string | null
): Promise<StockMixingPeriod> {
  const result = await db.execute(sql`
    WITH posted AS (
      SELECT id, voucher_type FROM vouchers
      WHERE company_id = ${companyId} AND optional = false AND deleted_at IS NULL
        ${startDate ? sql`AND COALESCE(effective_date, voucher_date) >= ${startDate}::date` : sql``}
        ${endDate ? sql`AND COALESCE(effective_date, voucher_date) <= ${endDate}::date` : sql``}
    ), ${stockMixingCtes(companyId)}
    SELECT * FROM mixing
  `);
  const row = result.rows[0];
  if (!row) throw new Error("Stock mixing reconciliation source unavailable");
  return {
    netExpense: roundCents(toMoney(String(row.value)).negated()),
    postedNetExpense: roundCents(toMoney(String(row.posted_value)).negated()),
    voucherCount: Number(row.voucher_count),
    legacyLineCount: Number(row.legacy_count),
    missingDocumentCount: Number(row.missing_count),
  };
}
