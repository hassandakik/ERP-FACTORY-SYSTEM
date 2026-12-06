-- Earlier reservations captured the physical bale, scan and invoice revision
-- without copying the signed description to the destination company's receipt.
-- The backfill reads and updates rows of every company, so it runs in the
-- company-scope maintenance mode (transaction-local) required by tenant RLS.
SELECT set_config('app.company_scope_maintenance', 'on', true);
WITH proven AS (
  SELECT r.id AS reservation_id,r.company_id,r.metadata,
         jsonb_strip_nulls(jsonb_build_object('baleType',nullif(trim(b.product_name),''),
                                              'articleCode',nullif(trim(b.article_code),''))) AS labels
  FROM retail_stock_operations r
  JOIN retail_stock_operations claim ON claim.id::text=r.metadata->>'sourceClaimId'
    AND claim.company_id::text=r.metadata->>'factoryCompanyId'
    AND claim.operation_type IN ('sack_factory_claim','sack_claim_reversed')
    AND ((r.operation_type='sack_source_reservation' AND claim.operation_type='sack_factory_claim')
      OR (r.operation_type='sack_reservation_reversed' AND claim.operation_type='sack_claim_reversed'
        AND claim.metadata->>'tripCorrectionId'=r.metadata->>'tripCorrectionId'))
    AND claim.metadata->>'factoryCompanyId'=claim.company_id::text
    AND claim.metadata->>'destinationReservationId'=r.id::text
    AND claim.metadata->>'customerId'=r.metadata->>'customerId'
    AND claim.metadata->>'orderId'=r.metadata->>'orderId'
    AND claim.metadata->>'dispatchId'=r.metadata->>'dispatchId'
    AND claim.metadata->>'baleReference'=r.metadata->>'baleReference'
    AND claim.metadata->>'retailCompanyId'=r.company_id::text
    AND claim.metadata->>'supplierId'=r.metadata->>'supplierId'
    AND claim.metadata->>'baleId'=r.metadata->>'baleId'
    AND claim.metadata->>'sourceFingerprint'=r.metadata->>'sourceFingerprint'
    AND claim.metadata->>'revision'=r.metadata->>'revision'
    AND claim.metadata->>'financialId'=r.metadata->>'financialId'
    AND claim.metadata->>'sourceScanId'=r.metadata->>'sourceScanId'
  JOIN factory_dispatch_trip_postings fp ON fp.company_id=claim.company_id
    AND fp.financial_id::text=r.metadata->>'financialId' AND fp.kind='POST'
    AND fp.order_id::text=r.metadata->>'orderId' AND fp.dispatch_id::text=r.metadata->>'dispatchId'
    AND fp.posting_revision::text=r.metadata->>'revision' AND fp.source_fingerprint=r.metadata->>'sourceFingerprint'
  JOIN factory_dispatch_trip_financial_bales b ON b.company_id=fp.company_id AND b.financial_id=fp.financial_id
    AND b.order_id=fp.order_id AND b.dispatch_id=fp.dispatch_id AND b.snapshot_revision=fp.posting_revision
    AND b.bale_id::text=r.metadata->>'baleId' AND b.source_scan_id::text=r.metadata->>'sourceScanId'
    AND b.bale_reference=r.metadata->>'baleReference'
  WHERE r.operation_type IN ('sack_source_reservation','sack_reservation_reversed')
    AND r.metadata->>'retailCompanyId'=r.company_id::text
)
UPDATE retail_stock_operations receipt SET metadata=proven.labels||receipt.metadata
FROM proven WHERE receipt.company_id=proven.company_id
 AND (receipt.id=proven.reservation_id OR (receipt.operation_type IN ('sack_intake_draft','pending_sack')
   AND receipt.metadata->>'sourceType'='factory' AND receipt.metadata->>'reservationId'=proven.reservation_id::text
   AND receipt.metadata->>'retailCompanyId'=proven.company_id::text
   AND receipt.metadata->>'orderId'=proven.metadata->>'orderId'
   AND receipt.metadata->>'dispatchId'=proven.metadata->>'dispatchId'
   AND receipt.metadata->>'sackReference'=proven.metadata->>'baleReference'
   AND receipt.metadata->>'baleReference'=proven.metadata->>'baleReference'
   AND receipt.metadata->>'sourceClaimId'=proven.metadata->>'sourceClaimId'
   AND receipt.metadata->>'factoryCompanyId'=proven.metadata->>'factoryCompanyId'
   AND receipt.metadata->>'supplierId'=proven.metadata->>'supplierId' AND receipt.metadata->>'baleId'=proven.metadata->>'baleId'
   AND receipt.metadata->>'financialId'=proven.metadata->>'financialId' AND receipt.metadata->>'revision'=proven.metadata->>'revision'
   AND receipt.metadata->>'sourceFingerprint'=proven.metadata->>'sourceFingerprint'))
 AND proven.labels||receipt.metadata<>receipt.metadata;
