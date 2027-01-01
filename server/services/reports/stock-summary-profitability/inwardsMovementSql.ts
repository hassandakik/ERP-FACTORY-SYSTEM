import { sql } from "drizzle-orm";

export type PeriodMovementRow = {
  source: string;
  lineId: number;
  locationId: number | null;
  stockItemId: number | null;
  day: string;
  quantity: string;
  value: string;
  basis: string;
  declaredValue: string | null;
  voucherId?: number | null;
  documentValue?: string | null;
  commercialCost?: string | null;
};

type MovementScope = { companyId: number; locationIds: number[]; startDate: string; endDate: string };

/** The posted vouchers and dated stock evidence of the period, and the linked receipts that were voided in full. */
const periodEvidenceSql = ({ companyId, locationIds, startDate, endDate }: MovementScope) => sql`
    posted AS NOT MATERIALIZED (
      SELECT v.*, COALESCE(v.effective_date, v.voucher_date) AS day
      FROM vouchers v
      WHERE v.company_id=${companyId} AND NOT v.optional AND v.deleted_at IS NULL
        AND COALESCE(v.effective_date, v.voucher_date) BETWEEN ${startDate}::date AND ${endDate}::date
    ),
    dated_evidence AS (
      SELECT e.* FROM inventory_value_movements e WHERE e.company_id=${companyId}
        AND (e.location_id IN ${locationIds} OR e.location_id IS NULL)
        AND e.movement_date BETWEEN ${startDate}::date AND ${endDate}::date
    ),
    voided_receipts AS (
      SELECT e.source_id,e.location_id,e.stock_item_id,e.movement_date
      FROM dated_evidence e
      JOIN intercompany_destination_receipts r ON r.id::text=e.source_id
        AND r.destination_company_id=e.company_id AND r.location_id=e.location_id
      JOIN intercompany_audit_events a ON a.event_key='ic-linked-receipt-reversed:'||r.id
        AND a.event_type='intercompany-linked-receipt-reversed' AND a.relationship_id=r.relationship_id
        AND a.payload->>'postingDate'=e.movement_date::text
      WHERE (r.accounting_basis='git' AND a.payload->>'destinationCompanyId'=e.company_id::text
        AND e.source_type IN ('intercompany-receipt-settlement','intercompany-receipt-settlement-reversal'))
        OR (r.accounting_basis='historical-periodic' AND a.payload->>'mode'='periodic-same-day-void'
        AND e.source_type IN ('intercompany-receipt-settlement','linked-periodic-original',
          'intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore'))
      GROUP BY e.source_id,e.location_id,e.stock_item_id,e.movement_date,r.accounting_basis
      HAVING SUM(e.quantity_delta)=0 AND SUM(e.value_delta)=0
        AND COUNT(*) FILTER(WHERE e.source_type IN ('intercompany-receipt-settlement','linked-periodic-original')
          AND e.quantity_delta>0)=1
        AND BOOL_OR(e.source_type IN ('intercompany-receipt-settlement-reversal','intercompany-periodic-stock-hold')
          AND e.quantity_delta<0)
        AND (r.accounting_basis<>'git' OR COUNT(*)=2)
    )`;

/** Container receipts and both legs of transfers. */
const receiptAndTransferSql = ({ companyId, locationIds, startDate, endDate }: MovementScope) => sql`
      SELECT 'offload', i.id, o.location_id, i.stock_item_id,
        COALESCE(c.offload_date,o.offloaded_at::date), i.quantity,
        CASE WHEN i.quantity < 0 THEN -1 ELSE 1 END * ABS(COALESCE(i.value_moved,i.total_value,i.quantity*i.rate,0)),
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.total_value IS NOT NULL THEN 'stored-total' WHEN i.rate IS NOT NULL THEN 'rate' ELSE 'missing' END,
        i.total_value,NULL::int,NULL::numeric,NULL::numeric
      FROM container_offload_items i JOIN container_offloads o ON o.id=i.offload_id
      JOIN containers c ON c.id=o.container_id
      WHERE c.company_id=${companyId} AND c.deleted_at IS NULL AND NOT o.optional
        AND o.location_id IN ${locationIds}
        AND COALESCE(c.offload_date,o.offloaded_at::date) BETWEEN ${startDate}::date AND ${endDate}::date
      UNION ALL
      SELECT 'transfer-in', i.id, t.destination_location_id, i.stock_item_id, v.day, i.quantity,
        ABS(COALESCE(i.value_moved,i.total_amount,i.quantity*i.rate,0)),
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.total_amount IS NOT NULL THEN 'stored-total' WHEN i.rate IS NOT NULL THEN 'rate' ELSE 'missing' END,
        i.total_amount,v.id,NULL,NULL
      FROM stock_transfer_items i JOIN stock_transfer_vouchers t ON t.id=i.transfer_id
      JOIN posted v ON v.id=t.voucher_id WHERE t.destination_location_id IN ${locationIds}
      UNION ALL
      SELECT 'transfer-out', i.id, COALESCE(i.source_location_id,t.source_location_id), i.stock_item_id, v.day, -i.quantity,
        -ABS(COALESCE(i.value_moved,i.total_amount,i.quantity*i.rate,0)),
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.total_amount IS NOT NULL THEN 'stored-total' WHEN i.rate IS NOT NULL THEN 'rate' ELSE 'missing' END,
        -i.total_amount,v.id,NULL,NULL
      FROM stock_transfer_items i JOIN stock_transfer_vouchers t ON t.id=i.transfer_id
      JOIN posted v ON v.id=t.voucher_id WHERE COALESCE(i.source_location_id,t.source_location_id) IN ${locationIds}`;

/** Adjustments, notes, sales, supplier returns and dated evidence. */
const adjustmentAndSaleSql = ({ companyId, locationIds }: MovementScope) => sql`
      SELECT CASE LOWER(TRIM(a.adjustment_type)) WHEN 'production' THEN 'production'
        WHEN 'consumption' THEN 'consumption' ELSE 'adjustment' END,
        i.id,a.location_id,i.stock_item_id,v.day,d.qty,
        CASE WHEN d.inward THEN 1 ELSE -1 END * ABS(COALESCE(i.value_moved,i.total_amount,i.quantity*i.rate,0)),
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.total_amount IS NOT NULL THEN 'stored-total' WHEN i.rate IS NOT NULL THEN 'rate' ELSE 'missing' END,
        CASE WHEN d.inward THEN 1 ELSE -1 END * ABS(i.total_amount),v.id,NULL,NULL
      FROM stock_adjustment_items i JOIN stock_adjustment_vouchers a ON a.id=i.adjustment_id
      JOIN posted v ON v.id=a.voucher_id
      CROSS JOIN LATERAL (SELECT LOWER(TRIM(COALESCE(a.adjustment_type,'')))='production'
        OR (LOWER(TRIM(COALESCE(a.adjustment_type,'')))<>'consumption' AND i.quantity>=0) AS inward) dir
      CROSS JOIN LATERAL (SELECT dir.inward, CASE WHEN dir.inward THEN ABS(i.quantity) ELSE -ABS(i.quantity) END AS qty) d
      WHERE a.location_id IN ${locationIds}
      UNION ALL
      SELECT CASE WHEN v.voucher_type='Credit Note' THEN 'customer-return' ELSE 'debit-note' END,
        i.id,i.location_id,i.stock_item_id,v.day,
        i.quantity * CASE WHEN v.voucher_type='Credit Note' THEN 1 ELSE -1 END,
        ABS(COALESCE(i.value_moved,i.quantity*i.inventory_cost,0)) * CASE WHEN v.voucher_type='Credit Note' THEN 1 ELSE -1 END,
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.inventory_cost IS NOT NULL THEN 'rate' ELSE 'missing' END, NULL,
        v.id,i.total_value,i.quantity*i.inventory_cost
      FROM credit_note_items i JOIN posted v ON v.id=i.voucher_id WHERE i.location_id IN ${locationIds}
      UNION ALL
      SELECT 'sale',i.id,v.location_id,i.stock_item_id,v.day,-i.quantity,
        -COALESCE(i.value_moved,ABS(COALESCE(i.total_cost,i.quantity*i.cost_price,0))),
        CASE WHEN i.value_moved IS NOT NULL THEN 'posted' WHEN i.total_cost IS NOT NULL THEN 'stored-total' WHEN i.cost_price IS NOT NULL THEN 'rate' ELSE 'missing' END,NULL,v.id,i.total_sales,i.total_cost
      FROM sales_items i JOIN posted v ON v.id=i.voucher_id WHERE v.location_id IN ${locationIds}
      UNION ALL
      SELECT 'supplier-return',r.id,r.location_id,r.stock_item_id,v.day,-r.quantity,-r.inventory_reduction_usd,'posted',NULL,v.id,r.supplier_credit_usd,NULL
      FROM erp_supplier_return_lines r JOIN posted v ON v.id=r.voucher_id AND v.company_id=r.company_id
      WHERE r.company_id=${companyId} AND r.location_id IN ${locationIds}
      UNION ALL
      SELECT CASE WHEN x.source_id IS NOT NULL THEN 'evidence:voided:' ELSE 'evidence:' END||e.source_type,e.id,e.location_id,e.stock_item_id,e.movement_date,
        COALESCE(e.quantity_delta,0),e.value_delta,'posted',NULL,NULL,NULL,NULL
      FROM dated_evidence e LEFT JOIN voided_receipts x ON x.source_id=e.source_id AND x.location_id=e.location_id
        AND x.stock_item_id=e.stock_item_id AND x.movement_date=e.movement_date
        AND e.source_type IN ('intercompany-receipt-settlement','intercompany-receipt-settlement-reversal',
          'linked-periodic-original','intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore')`;

// Match the historical replay's exact direction and cost basis. Both transfer
// legs are retained: location reports need them even when company net is zero.
// Negative movements here are retained for the next phase, not counted as receipts.
export function periodMovementSql(scope: MovementScope) {
  return sql`
    WITH ${periodEvidenceSql(scope)},
    movements(source, line_id, location_id, stock_item_id, day, qty, value, basis, declared, voucher_id, document_value, commercial_cost) AS (
      ${receiptAndTransferSql(scope)}
      UNION ALL
      ${adjustmentAndSaleSql(scope)}
    )
    SELECT source,line_id AS "lineId",location_id AS "locationId",stock_item_id AS "stockItemId",
      day::text,qty::text AS quantity,value::text,basis,declared::text AS "declaredValue",voucher_id AS "voucherId",
      document_value::text AS "documentValue",commercial_cost::text AS "commercialCost"
    FROM movements ORDER BY day,source,line_id
  `;
}
