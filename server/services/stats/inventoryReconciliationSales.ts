import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";

// One candidate per item/location/day. Do not attribute end-of-day stock
// changes to sales if that item had any recorded non-sale movement that day.
export async function readInventoryReconciliationSales(tx: DatabaseOrTransaction, company: number, day: string) {
  const result = await tx.execute(sql`
    WITH day_vouchers AS (
      SELECT id, voucher_type, voucher_number, location_id FROM vouchers
      WHERE company_id = ${company} AND NOT optional AND deleted_at IS NULL
        AND COALESCE(effective_date, voucher_date) = ${day}::date
    ), non_sale AS (
      SELECT i.location_id, i.stock_item_id FROM day_vouchers v
        JOIN credit_note_items i ON i.voucher_id = v.id
      UNION ALL SELECT a.location_id, i.stock_item_id FROM day_vouchers v
        JOIN stock_adjustment_vouchers a ON a.voucher_id = v.id
        JOIN stock_adjustment_items i ON i.adjustment_id = a.id
      UNION ALL SELECT t.destination_location_id, i.stock_item_id FROM day_vouchers v
        JOIN stock_transfer_vouchers t ON t.voucher_id = v.id
        JOIN stock_transfer_items i ON i.transfer_id = t.id
      UNION ALL SELECT i.source_location_id, i.stock_item_id FROM day_vouchers v
        JOIN stock_transfer_vouchers t ON t.voucher_id = v.id
        JOIN stock_transfer_items i ON i.transfer_id = t.id
      UNION ALL SELECT o.location_id, i.stock_item_id FROM containers c
        JOIN container_offloads o ON o.container_id = c.id AND NOT o.optional
        JOIN container_offload_items i ON i.offload_id = o.id
        WHERE c.company_id = ${company} AND COALESCE(c.offload_date, o.offloaded_at::date) = ${day}::date
      UNION ALL SELECT r.location_id, i.stock_item_id FROM intercompany_destination_receipts r
        JOIN intercompany_destination_receipt_items i ON i.receipt_id = r.id
        WHERE r.destination_company_id = ${company} AND r.posting_date = ${day}::date
      UNION ALL SELECT m.location_id, m.stock_item_id FROM canonical_stock_movements m
        WHERE m.company_id = ${company} AND (m.occurred_at AT TIME ZONE 'UTC')::date = ${day}::date
          AND m.source_type IN ('intercompany-linked-receipt-compensation','intercompany-linked-receipt-repost','intercompany-linked-receipt-restore')
      UNION ALL SELECT m.location_id, m.stock_item_id FROM inventory_value_movements m
        WHERE m.company_id = ${company} AND m.movement_date = ${day}::date
    )
    SELECT l.id AS location_id, l.name AS location, s.id AS item_id, s.code, s.name,
      string_agg(DISTINCT v.voucher_number, ', ' ORDER BY v.voucher_number) AS reference,
      SUM(i.quantity)::text AS quantity, SUM(i.value_moved)::text AS moved
    FROM day_vouchers v
    JOIN sales_items i ON i.voucher_id = v.id
    JOIN stock_items s ON s.id = i.stock_item_id AND s.company_id = ${company}
    JOIN locations l ON l.id = v.location_id AND l.company_id = ${company} AND l.deleted_at IS NULL
    WHERE v.voucher_type = 'Sales' AND NOT EXISTS (
      SELECT 1 FROM non_sale n
      WHERE (n.location_id IS NULL OR n.location_id = l.id) AND (n.stock_item_id IS NULL OR n.stock_item_id = s.id)
    )
    GROUP BY l.id, l.name, s.id, s.code, s.name
    HAVING bool_and(i.quantity > 0 AND i.value_moved IS NOT NULL AND i.value_moved = i.total_cost)
    ORDER BY l.id, s.id LIMIT 2001
  `);
  return result.rows as {
    location_id: number;
    location: string;
    item_id: number;
    code: string;
    name: string;
    reference: string;
    quantity: string;
    moved: string;
  }[];
}
