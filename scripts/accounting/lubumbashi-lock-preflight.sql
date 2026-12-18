-- Read-only preflight for the Lubumbashi management cutoff. Run under the
-- existing authorized trade read scope. No lock or freight correction is posted.
-- Reconcile the number of rows with the open-trade list before relying on it.
WITH candidates AS (
  SELECT t.id AS trade_id, p.id AS po_id, p.freight, c.container_number,
         least(v.voucher_date,v.effective_date) AS original_day,
         bc.confirmed_landed_cost AS landed_cost,
         t.source_company_id=13 AND c.company_id=13 AND p.container_id=t.physical_container_id
           AND p.status='Open' AND p.freight>=0 AND v.company_id=1
           AND public.properties_historical_trade_origin(t.id) AS historical_link,
         public.erp_management_locked_through(1) AS locked_through
  FROM public.intercompany_trades t
  LEFT JOIN public.purchase_orders p ON p.id=t.destination_po_id AND p.company_id=1
  LEFT JOIN public.vouchers v ON v.id=p.voucher_id
  LEFT JOIN public.containers c ON c.id=t.physical_container_id
  LEFT JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
  WHERE t.destination_company_id=1 AND t.state='active'
    AND NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=t.id)
)
SELECT locked_through,
       CASE WHEN original_day IS NULL THEN 'missing voucher date'
            WHEN original_day>DATE '2026-12-08' THEN 'after cutoff'
            WHEN historical_link IS NOT TRUE THEN 'review link'
            WHEN public.properties_historical_cost_chain_ok(trade_id,NULL::date,landed_cost) IS NOT TRUE
              THEN 'review landed cost'
            ELSE 'verified historical chain' END AS result,
       count(*) AS trades, count(*) FILTER (WHERE freight=0) AS zero_freight
FROM candidates
GROUP BY 1,2 ORDER BY 1,2;
