import { readErpInventoryCostBasis } from "./erpInventoryCostBasis";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents } from "../../lib/money";
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";

/**
 * Read the current, posted sale and mixing evidence for the same company and
 * effective-date cutoff as Net Position. The inventory mirror journal is
 * intentionally excluded: it is the other side of the same stock movement.
 * Exact persisted movement values take priority; old document values are
 * explicitly marked as legacy. No stock or accounting mutation occurs here.
 */
export async function readErpNetPositionReconciliation(
  companyId: number,
  asOf: string,
  periodicInventory: boolean,
  isLive: boolean
): Promise<ErpNetPositionReconciliation> {
  const result = await db.execute(sql`
    WITH posted AS (
      SELECT id, voucher_type FROM vouchers
      WHERE company_id = ${companyId} AND optional = false AND deleted_at IS NULL
        AND COALESCE(effective_date, voucher_date) <= ${asOf}::date
    ), sales AS (
      SELECT COALESCE(SUM(si.total_sales), 0) AS revenue,
             COALESCE(SUM(si.total_cost), 0) AS cost
      FROM posted v
      JOIN sales_items si ON si.voucher_id = v.id
      JOIN stock_items s ON s.id = si.stock_item_id AND s.company_id = ${companyId}
    ), mixed AS (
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
    SELECT sales.revenue::text, sales.cost::text, mixing.* FROM sales CROSS JOIN mixing
  `);
  const row = result.rows[0] as {
    revenue: string; cost: string; value: string; posted_value: string;
    voucher_count: number; legacy_count: number; missing_count: number;
  } | undefined;
  if (!row) throw new Error("ERP net position reconciliation source unavailable");

  // A retired PO voucher can leave a live offload without the purchase
  // document. This is an evidence warning, never a guessed payable.
  const coverage = isLive ? await db.execute(sql`
    SELECT COUNT(*)::int AS missing
    FROM purchase_orders p
    JOIN containers c ON c.id = p.container_id AND c.company_id = p.company_id
    LEFT JOIN vouchers v ON v.id = p.voucher_id AND v.company_id = p.company_id
    WHERE p.company_id = ${companyId} AND c.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM container_offloads o WHERE o.container_id = c.id AND o.optional = false)
      AND (v.id IS NULL OR v.deleted_at IS NOT NULL OR v.optional = true)
  `) : null;
  const costBasis = isLive && periodicInventory
    ? await readErpInventoryCostBasis(companyId, asOf)
    : { inventoryCostBasisDifference: null, inventoryQuantityMismatchCount: null };
  return {
    ...costBasis,
    periodicInventory,
    salesRevenue: roundCents(row.revenue),
    salesCost: roundCents(row.cost),
    stockMixingAdjustment: roundCents(row.value),
    postedMixingAdjustment: roundCents(row.posted_value),
    mixingVoucherCount: Number(row.voucher_count),
    legacyMixingLineCount: Number(row.legacy_count),
    missingMixingDocumentCount: Number(row.missing_count),
    offloadedUnpostedPurchaseCount: coverage ? Number(coverage.rows[0]?.missing ?? 0) : null,
  };
}
