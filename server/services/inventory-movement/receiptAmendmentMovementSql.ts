import { sql } from "drizzle-orm";

/** Only the exact original dated receipt/return and its audited inverse
 * disappear from the operational movement list. Incomplete or mismatched
 * pairs remain visible. The underlying valuation evidence is never removed. */
export const receiptAmendmentMovementSql = sql`
    canceled_amendment_evidence AS (
      SELECT original.id AS original_id, inverse.id AS inverse_id
      FROM dated_evidence original
      JOIN public.ic_receipt_amendment_effective amendment
        ON amendment.destination_company_id=original.company_id AND amendment.location_id=original.location_id
        AND ((original.source_type='intercompany-receipt-settlement' AND original.source_id=amendment.receipt_id::text
             AND original.movement_date=amendment.posting_date)
          OR (original.source_type='linked-receipt-partial-return' AND original.source_id=amendment.partial_revision_id::text))
      JOIN dated_evidence inverse ON inverse.company_id=original.company_id AND inverse.location_id=original.location_id
        AND inverse.stock_item_id=original.stock_item_id AND inverse.source_id=amendment.partial_revision_id::text
        AND inverse.movement_date=original.movement_date AND inverse.quantity_delta=-original.quantity_delta
        AND inverse.value_delta=-original.value_delta
        AND inverse.source_type=CASE WHEN original.source_type='intercompany-receipt-settlement'
          THEN 'ic-receipt-amendment-receipt-inverse' ELSE 'ic-receipt-amendment-return-inverse' END
      WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(amendment.payload#>'{diagnostic,stock}') article
        JOIN LATERAL jsonb_array_elements(article->'values') evidence ON true
        WHERE (article#>>'{item,stockItemId}')::integer=original.stock_item_id
          AND (evidence->>'id')::bigint=original.id)
    ),
    amendment_incomplete_or_unique AS (
      SELECT original_id,inverse_id FROM canceled_amendment_evidence c
      WHERE (SELECT count(*) FROM canceled_amendment_evidence b WHERE b.original_id=c.original_id)=1
        AND (SELECT count(*) FROM canceled_amendment_evidence b WHERE b.inverse_id=c.inverse_id)=1
    )
`;
