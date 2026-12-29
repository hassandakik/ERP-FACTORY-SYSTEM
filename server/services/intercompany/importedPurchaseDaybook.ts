// Operational only: the imported Purchase already owns the revised PO costs.
// Never add journal gross totals: source resale and net-cost legs repeat value.
const revisedTrade = `
  r.state = 'completed'
  AND r.kind IN ('line_edit', 'shared_invoice_confirm', 'shared_invoice_reallocate')
  AND cardinality(r.posted_voucher_ids) > 0
`;

const linkedPurchase = `
  JOIN purchase_orders po ON po.container_id = t.physical_container_id
    AND ((po.company_id = t.source_company_id AND EXISTS (
      SELECT 1 FROM intercompany_trade_source_pos sp WHERE sp.trade_id = t.id AND sp.source_po_id = po.id
    )) OR (po.company_id = t.destination_company_id AND po.id = t.destination_po_id))
`;

export const revisedImportedPurchaseAmountSql = `CASE
  WHEN v.voucher_type = 'Purchase' AND v.currency = 'USD' AND NOT v.optional THEN (
    SELECT SUM(ROUND(COALESCE(po.items_total,0) + COALESCE(po.freight,0) + COALESCE(po.surcharge,0)
      + COALESCE(po.fumigation,0) + COALESCE(po.document_charges,0) + COALESCE(po.other_charges,0)
      - COALESCE(po.discount,0), 2))
    FROM intercompany_trades t
    ${linkedPurchase}
    WHERE t.state = 'active' AND po.company_id = v.company_id AND po.voucher_id = v.id
      AND NOT EXISTS (SELECT 1 FROM public.ic_receipt_amendment_effective a WHERE a.trade_id=t.id)
      AND EXISTS (SELECT 1 FROM intercompany_trade_revisions r WHERE r.trade_id = t.id AND ${revisedTrade})
      AND EXISTS (
        SELECT 1 FROM accounting_posting_requests original
        WHERE original.company_id = v.company_id AND original.voucher_id = v.id
          AND ((original.source_type = 'ic-container-source-purchase' AND v.company_id = t.source_company_id)
            OR (original.source_type = 'ic-container-destination' AND v.company_id = t.destination_company_id))
      )
  ) ELSE NULL
END`;

// The migrated source PO has no earlier source-company purchase row. Show that
// original source purchase after a real historical revision, not the migration
// clearing, resale or adjustment journals; never invent a new transaction date.
export const revisedHistoricalSourcePurchaseSql = `EXISTS (
  SELECT 1 FROM intercompany_trades t
  JOIN purchase_orders po ON po.id = t.original_supplier_po_id AND po.company_id = t.source_company_id
    AND po.container_id = t.physical_container_id
  JOIN intercompany_trade_revisions r ON r.trade_id = t.id
  WHERE t.state = 'active' AND po.voucher_id = v.id AND po.company_id = v.company_id
    AND v.voucher_type = 'Purchase' AND NOT v.optional
    AND ${revisedTrade} AND r.evidence->>'historicalAdjustment' = 'true'
)`;

// Exact completed revision membership; All Daybook previously lacked the
// ordinary Daybook exclusion for phase3 linked cost journals.
export const visibleImportedPurchaseAdjustmentSql = `NOT (
  v.voucher_type = 'Journal' AND v.source_module IS NOT DISTINCT FROM 'INTERCOMPANY_CONTAINER'
  AND EXISTS (
    SELECT 1 FROM accounting_posting_requests p
    JOIN intercompany_trade_revisions r ON v.id = ANY(r.posted_voucher_ids)
      AND (p.source_id = r.id::text OR split_part(p.source_id, ':', 1) = r.id::text)
    JOIN intercompany_trades t ON t.id = r.trade_id AND t.state = 'active'
    ${linkedPurchase}
    JOIN vouchers original ON original.id = po.voucher_id AND original.company_id = po.company_id
    WHERE p.company_id = v.company_id AND p.voucher_id = v.id
      AND ${revisedTrade} AND po.company_id = v.company_id
      AND original.voucher_type = 'Purchase' AND original.deleted_at IS NULL AND NOT original.optional
      AND ((p.source_type IN ('ic-phase3-source-sale', 'ic-phase3-source-cost')
              AND v.company_id = t.source_company_id AND p.source_id = r.id::text)
        OR (p.source_type = 'ic-phase3-source-adjustment' AND v.company_id = t.source_company_id
              AND p.source_id = r.id::text || ':' || po.id)
        OR (p.source_type = 'ic-phase3-destination-git' AND v.company_id = t.destination_company_id
              AND p.source_id = r.id::text))
  )
)`;
