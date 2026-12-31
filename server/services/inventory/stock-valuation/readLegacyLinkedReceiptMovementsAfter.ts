import { companyHasRule } from "../../company-rules/companyRuleRegistry";
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";

type ReceiptMovement = {
  locationId: number;
  stockItemId: number;
  quantityDelta: string;
  valueDelta: string;
  lineId: number;
  day: string;
};

/** Standard linked receipts changed the live inventory and saved canonical
 * receipt items, but did not write a dated valuation row. Replay that verified
 * original movement when reconstructing stock before the receipt. */
export async function readLegacyLinkedReceiptMovementsAfter(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  asOfDate: string,
  throughDate?: string
): Promise<ReceiptMovement[]> {
  if (companyHasRule(companyId, "gc_lshi_position")) return [];
  const result = await executor.execute<ReceiptMovement>(sql`
    SELECT i.id AS "lineId", r.posting_date::text AS day, r.location_id AS "locationId", i.stock_item_id AS "stockItemId", i.quantity::text AS "quantityDelta",
      i.value_moved::text AS "valueDelta"
    FROM intercompany_destination_receipts r
    JOIN companies c ON c.id=r.destination_company_id AND c.company_type='erp'
      AND lower(trim(c.name))<>'kinshasa'
    JOIN intercompany_destination_receipt_items i ON i.receipt_id=r.id
    JOIN canonical_stock_movements m ON m.id=i.canonical_movement_id
      AND m.company_id=r.destination_company_id AND m.location_id=r.location_id
      AND m.stock_item_id=i.stock_item_id AND m.source_id=r.trade_id::text
      AND m.movement_kind='receipt' AND m.source_type='intercompany-destination-receipt'
      AND m.reversal_of_movement_id IS NULL AND m.quantity_delta=i.quantity
      AND round(m.quantity_delta*m.unit_cost,2)=i.value_moved
    JOIN intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id::text
      AND a.event_type='intercompany-destination-stock-received'
      AND a.relationship_id=r.relationship_id AND a.payload->>'tradeId'=r.trade_id::text
      AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND a.payload->>'locationId'=r.location_id::text
      AND a.payload->>'accountingBasis'=r.accounting_basis
      AND a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v1'
    WHERE r.destination_company_id=${companyId} AND r.location_id IN ${locationIds}
      AND r.posting_date>${asOfDate}::date
      AND (${throughDate ?? null}::date IS NULL OR r.posting_date<=${throughDate ?? null}::date)
      AND NOT EXISTS (
        SELECT 1 FROM inventory_value_movements v
        WHERE v.company_id=r.destination_company_id AND v.location_id=r.location_id
          AND v.stock_item_id=i.stock_item_id AND v.source_id=r.id::text
          AND v.source_type IN ('linked-periodic-original','intercompany-receipt-settlement')
      )
      AND NOT EXISTS (
        SELECT 1 FROM canonical_stock_movements reversal
        WHERE reversal.company_id=r.destination_company_id AND reversal.reversal_of_movement_id=m.id
      )
  `);
  return result.rows;
}
