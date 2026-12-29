import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents, toMoney } from "../../lib/money";
import { companyStockValue } from "../inventory/stock-valuation/stockValuation";

const linkedCostMovementTypes = sql`('intercompany-receipt-settlement','intercompany-receipt-settlement-reversal','linked-periodic-original',
  'intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore','linked-receipt-partial-return',
  'ic-receipt-amendment-receipt','ic-receipt-amendment-receipt-inverse','ic-receipt-amendment-return-inverse')`;

/**
 * Periodic inventory: reconcile the saved document cost basis to the current
 * stock value. This is evidence, not a journal or a change to inventory.
 * Do not present it as explained when quantities cannot be reconstructed.
 */
export async function readErpInventoryCostBasis(companyId: number, asOf: string) {
  const result = await db.execute(sql`
    WITH posted AS MATERIALIZED (
      SELECT id,voucher_type FROM vouchers WHERE company_id=${companyId}
      AND optional=false AND deleted_at IS NULL AND COALESCE(effective_date,voucher_date)<=${asOf}::date
    ), received AS (
      SELECT i.stock_item_id AS id,SUM(i.quantity) AS qty,SUM(i.total_value) AS value
      FROM container_offload_items i JOIN container_offloads o ON o.id=i.offload_id
      JOIN containers c ON c.id=o.container_id AND c.company_id=${companyId}
      WHERE c.deleted_at IS NULL AND o.optional=false AND COALESCE(c.offload_date,o.offloaded_at::date)<=${asOf}::date
      GROUP BY i.stock_item_id
    ), linked_receipts AS (
      -- Linked periodic receipts use dated inventory evidence instead of container offload rows.
      -- Signed hold/restore movements cancel suspended or reversed receipts without double-counting.
      SELECT m.stock_item_id AS id,SUM(m.quantity_delta) AS qty,SUM(m.value_delta) AS value
      FROM inventory_value_movements m
      JOIN locations l ON l.id=m.location_id AND l.company_id=${companyId} AND l.deleted_at IS NULL
      WHERE m.company_id=${companyId} AND m.movement_date<=${asOf}::date
        AND m.source_type IN ${linkedCostMovementTypes}
      GROUP BY m.stock_item_id
    ), sold AS (
      SELECT i.stock_item_id AS id,SUM(i.quantity) AS qty,SUM(i.total_cost) AS value
      FROM sales_items i JOIN posted p ON p.id=i.voucher_id GROUP BY i.stock_item_id
    ), notes AS (
      SELECT i.stock_item_id AS id,
        SUM(CASE WHEN p.voucher_type='Credit Note' THEN i.quantity ELSE -i.quantity END) AS qty,
        SUM(CASE WHEN p.voucher_type='Credit Note' THEN ABS(COALESCE(i.value_moved,i.quantity*i.inventory_cost))
                 ELSE -ABS(COALESCE(i.value_moved,i.quantity*i.inventory_cost)) END) AS value
      FROM credit_note_items i JOIN posted p ON p.id=i.voucher_id
      WHERE p.voucher_type IN ('Credit Note','Debit Note') GROUP BY i.stock_item_id
    ), adjustments AS (
      SELECT i.stock_item_id AS id,
        SUM(CASE WHEN lower(btrim(a.adjustment_type))='production' THEN ABS(i.quantity)
                 WHEN lower(btrim(a.adjustment_type))='consumption' THEN -ABS(i.quantity) ELSE i.quantity END) AS qty,
        SUM(CASE WHEN lower(btrim(a.adjustment_type))='production'
                      OR (lower(btrim(a.adjustment_type))='mixed' AND i.quantity>0)
                 THEN ABS(COALESCE(i.value_moved,i.total_amount))
                 ELSE -ABS(COALESCE(i.value_moved,i.total_amount)) END) AS value
      FROM stock_adjustment_items i JOIN stock_adjustment_vouchers a ON a.id=i.adjustment_id
      JOIN posted p ON p.id=a.voucher_id
      JOIN locations l ON l.id=a.location_id AND l.company_id=${companyId}
      WHERE lower(btrim(a.adjustment_type)) IN ('production','consumption','mixed')
      GROUP BY i.stock_item_id
    ), returned AS (
      SELECT r.stock_item_id AS id,SUM(r.quantity) AS qty,SUM(r.inventory_reduction_usd) AS value
      FROM erp_supplier_return_lines r JOIN posted p ON p.id=r.voucher_id
      WHERE r.company_id=${companyId} GROUP BY r.stock_item_id
    ), management_cost AS (
      SELECT stock_item_id AS id,SUM(value_delta) AS value FROM inventory_value_movements
      WHERE company_id=${companyId} AND source_type='management-container-cost' AND movement_date<=${asOf}::date GROUP BY stock_item_id
    ), stock AS (
      SELECT i.stock_item_id AS id,SUM(i.quantity) AS qty
      FROM inventory i JOIN locations l ON l.id=i.location_id AND l.company_id=${companyId}
      WHERE i.company_id=${companyId} AND l.deleted_at IS NULL GROUP BY i.stock_item_id
    ), items AS (
      SELECT s.id,
        COALESCE(s.opening_qty,0)+COALESCE(received.qty,0)+COALESCE(linked_receipts.qty,0)-COALESCE(sold.qty,0)
          +COALESCE(notes.qty,0)+COALESCE(adjustments.qty,0)-COALESCE(returned.qty,0) AS expected_qty,
        COALESCE(stock.qty,0) AS current_qty,
        COALESCE(s.opening_value,0)+COALESCE(received.value,0)+COALESCE(linked_receipts.value,0)-COALESCE(sold.value,0)
          +COALESCE(notes.value,0)+COALESCE(adjustments.value,0)-COALESCE(returned.value,0)+COALESCE(management_cost.value,0) AS expected_value
      FROM stock_items s LEFT JOIN received ON received.id=s.id LEFT JOIN sold ON sold.id=s.id
      LEFT JOIN linked_receipts ON linked_receipts.id=s.id
      LEFT JOIN notes ON notes.id=s.id LEFT JOIN adjustments ON adjustments.id=s.id
      LEFT JOIN returned ON returned.id=s.id LEFT JOIN stock ON stock.id=s.id LEFT JOIN management_cost ON management_cost.id=s.id
      WHERE s.company_id=${companyId}
    )
    SELECT COALESCE(SUM(expected_value),0)::text AS expected_value,
           COUNT(*) FILTER (WHERE ABS(expected_qty-current_qty)>0.0001)::int AS quantity_mismatches,
           (SELECT COUNT(*)::int FROM stock_adjustment_vouchers a JOIN posted p ON p.id=a.voucher_id
            WHERE lower(btrim(a.adjustment_type)) NOT IN ('production','consumption','mixed')) AS unsupported_adjustments,
           (SELECT COUNT(*)::int FROM inventory i JOIN stock_items s ON s.id=i.stock_item_id
            WHERE i.company_id=${companyId} AND upper(COALESCE(s.uom,''))='BALE'
              AND EXISTS (SELECT 1 FROM factory_bale_products p WHERE p.company_id=${companyId}
                AND s.code IN (p.code,p.article_code))) AS factory_mirrors
    FROM items
  `);
  return costBasisDifferenceOf(companyId, result.rows[0]);
}

/** Compare the reconstructed cost basis with the current stock value, only
 * when every quantity reconstructs and no unsupported source is present. */
async function costBasisDifferenceOf(companyId: number, row: Record<string, unknown> | undefined) {
  if (!row) throw new Error("ERP inventory cost-basis reconciliation unavailable");
  const quantityMismatchCount = Number(row.quantity_mismatches);
  if (quantityMismatchCount !== 0 || Number(row.unsupported_adjustments) !== 0 || Number(row.factory_mirrors) !== 0) {
    return { inventoryCostBasisDifference: null, inventoryQuantityMismatchCount: quantityMismatchCount };
  }
  const stock = await companyStockValue(db, companyId);
  return {
    inventoryCostBasisDifference: roundCents(toMoney(stock).minus(toMoney(String(row.expected_value)))),
    inventoryQuantityMismatchCount: quantityMismatchCount,
  };
}
