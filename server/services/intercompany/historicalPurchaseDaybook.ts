// Operational Daybook projection only. Historical conversion vouchers and their
// revisions are immutable; the GL, creditor statements and audit trail keep
// every posted leg. Display the revised PO on its original purchase row.
const historicalRevision = `
  r.state = 'completed'
  AND r.kind = 'line_edit'
  AND r.evidence->>'historicalAdjustment' = 'true'
  AND r.evidence#>>'{costAdjustment,version}' IN ('2', '3')
`;

const originalPurchaseJoin = `
  JOIN purchase_orders po ON po.container_id = t.physical_container_id
    AND ((po.id = t.original_supplier_po_id AND po.company_id = t.source_company_id)
      OR (po.id = t.destination_po_id AND po.company_id = t.destination_company_id))
`;

// Exact posting identity and completed revision evidence, never narration.
export const visibleHistoricalPurchaseAdjustmentSql = `NOT (
  v.voucher_type = 'Journal' AND v.source_module IS NOT DISTINCT FROM 'INTERCOMPANY_CONTAINER'
  AND EXISTS (
    SELECT 1 FROM accounting_posting_requests p
    JOIN intercompany_trade_revisions r ON p.source_id = r.id::text
    JOIN intercompany_trades t ON t.id = r.trade_id AND t.state = 'active'
    ${originalPurchaseJoin}
    JOIN vouchers original ON original.id = po.voucher_id AND original.company_id = po.company_id
    WHERE p.company_id = v.company_id AND p.voucher_id = v.id
      AND v.id = ANY(r.posted_voucher_ids)
      AND p.source_type ~ ('^ic-historical-cost-v' || (r.evidence#>>'{costAdjustment,version}') ||
        '-(supplier|freight|freight-[0-9]+|resale|net-cost|destination)$')
      AND ((p.source_type LIKE '%-destination' AND v.company_id = t.destination_company_id)
        OR (p.source_type NOT LIKE '%-destination' AND v.company_id = t.source_company_id))
      AND ${historicalRevision}
      AND po.company_id = v.company_id
      AND original.voucher_type = 'Purchase' AND original.currency = 'USD'
      AND original.deleted_at IS NULL AND NOT original.optional
      AND v.deleted_at IS NULL AND NOT v.optional
  )
)`;

// The revised PO's current landed value is the completed revision amount,
// not the sum of all journal totals (source resale/net cost would double it).
export const historicalPurchaseDaybookAmountSql = `CASE
  WHEN v.voucher_type = 'Purchase' AND v.currency = 'USD' AND NOT v.optional THEN
    COALESCE((
      SELECT r.amount_after
      FROM intercompany_trades t
      ${originalPurchaseJoin}
      JOIN intercompany_trade_revisions r ON r.trade_id = t.id
      WHERE t.state = 'active' AND po.voucher_id = v.id AND po.company_id = v.company_id
        AND ${historicalRevision}
      ORDER BY r.revision_number DESC LIMIT 1
    ), v.total_amount)
  ELSE v.total_amount
END`;

// In the ordinary Daybook the conversion purchases are hidden by the existing
// "historical OTW" filter. Use the original pre-conversion destination voucher
// from its immutable manifest instead, so its historical number/date survive.
export const historicalLegacyPurchaseJoin = `
  FROM intercompany_trades t
  JOIN intercompany_audit_events a ON a.source_reference = t.id::text
    AND a.source_company_id = t.source_company_id AND a.relationship_id = t.relationship_id
    AND a.event_key = 'properties-historical-otw:v1:' || t.physical_container_id
    AND a.event_type = 'properties-historical-otw-converted'
    AND a.payload#>>'{manifest,version}' = 'historical-po-source-manifest-v2'
  JOIN purchase_orders po ON po.id = t.destination_po_id AND po.company_id = t.destination_company_id
    AND po.container_id = t.physical_container_id
    AND a.payload#>>'{manifest,destinationPoId}' = po.id::text
    AND a.payload#>>'{manifest,destinationPurchaseVoucherId}' = po.voucher_id::text
  JOIN intercompany_trade_revisions r ON r.trade_id = t.id
  WHERE t.state = 'active' AND t.destination_company_id = v.company_id
    AND a.payload#>>'{manifest,originalPo,voucherId}' = v.id::text
    AND a.payload#>>'{manifest,originalPo,id}' = po.id::text
    AND ${historicalRevision}
`;

export const historicalOriginalPurchaseDaybookAmountSql = `CASE
  WHEN v.voucher_type = 'Purchase' AND v.currency = 'USD' AND NOT v.optional THEN
    COALESCE((
      SELECT r.amount_after ${historicalLegacyPurchaseJoin}
      ORDER BY r.revision_number DESC LIMIT 1
    ), (${historicalPurchaseDaybookAmountSql}))
  ELSE v.total_amount
END`;
