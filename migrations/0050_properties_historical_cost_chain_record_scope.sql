-- Preserve deployed 0048/0049. Disambiguate the source/destination SQL aliases
-- and PL/pgSQL record so the historical cost guard can reach its existing checks.
CREATE OR REPLACE FUNCTION public.properties_historical_cost_chain_ok(trade_key integer, through_day date, expected numeric)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE t RECORD; p RECORD; m jsonb; r RECORD; initial numeric; running numeric; delta numeric; a numeric;
  basis integer; original_vid integer; external_supplier integer; original_day date; last_day date; next_version integer:=2;
  ids integer[]; seen integer[]; cost_voucher integer; matching integer;
  adj jsonb; field text; idx integer; j integer; prior_amount numeric; next_amount numeric;
  supplier_delta numeric; freight_delta numeric; goods_delta numeric; charge_delta numeric;
  original_payer text; freight_id integer; handover_id integer; goods_running numeric;
  fields text[]:=ARRAY['freight','surcharge','fumigation','documentCharges','discount','otherCharges'];
  charge_running numeric[]:=ARRAY[]::numeric[]; saw_v2 boolean:=FALSE; cost_purchase_row RECORD;
BEGIN
 SELECT * INTO t FROM public.intercompany_trades WHERE id=trade_key;
 IF NOT FOUND OR t.state<>'active' OR expected IS NULL OR expected<=0 THEN RETURN FALSE; END IF;
 SELECT * INTO p FROM public.intercompany_relationship_policies WHERE id=t.relationship_id;
 IF NOT FOUND OR p.source_company_id<>t.source_company_id OR p.destination_company_id<>t.destination_company_id THEN RETURN FALSE; END IF;
 SELECT e.payload->'manifest' INTO m FROM public.intercompany_audit_events e
  WHERE e.event_type='properties-historical-otw-converted' AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id
    AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
 IF NOT FOUND OR m->>'version' IS DISTINCT FROM 'historical-po-source-manifest-v2' THEN RETURN FALSE; END IF;
 IF m#>>'{accountingPolicy,sourcePurchaseAccountId}' IS DISTINCT FROM p.source_purchase_account_id::text
 OR m#>>'{accountingPolicy,sourceReceivableAccountId}' IS DISTINCT FROM p.source_receivable_account_id::text
 OR m#>>'{accountingPolicy,sourceSalesAccountId}' IS DISTINCT FROM p.source_sales_account_id::text
 OR m#>>'{accountingPolicy,sourceCostAccountId}' IS DISTINCT FROM p.source_cost_account_id::text
 OR m#>>'{accountingPolicy,destinationGitAccountId}' IS DISTINCT FROM p.destination_git_account_id::text
 OR m#>>'{accountingPolicy,destinationSupplierId}' IS DISTINCT FROM p.destination_supplier_id::text THEN RETURN FALSE; END IF;
 initial := (m->>'confirmedLandedCost')::numeric;
 original_vid := (m->>'destinationPurchaseVoucherId')::integer;
 IF initial IS NULL OR initial<=0 OR original_vid IS NULL OR p.destination_supplier_id IS NULL THEN RETURN FALSE; END IF;
 IF m#>>'{periodicEvidence,mode}' IN('legacy-periodic','legacy-subsidiary-periodic') THEN
   basis := (m#>>'{periodicEvidence,purchaseAccountId}')::integer;
   IF basis IS NULL OR EXISTS(SELECT 1 FROM public.gl_inventory_cutovers WHERE company_id=t.destination_company_id) THEN RETURN FALSE; END IF;
 ELSIF m#>>'{capitalization,mode}' IN('direct-git','purchase-and-git') THEN
   basis := p.destination_git_account_id;
 ELSE RETURN FALSE; END IF;
 SELECT source_purchase.supplier_id INTO external_supplier FROM public.purchase_orders AS source_purchase
  WHERE source_purchase.id=t.original_supplier_po_id AND source_purchase.company_id=t.source_company_id;
 IF external_supplier IS NULL OR NOT EXISTS(SELECT 1 FROM public.properties_supplier_aliases s WHERE s.source_supplier_id=(m#>>'{originalPo,supplierId}')::integer
      AND s.target_supplier_id=external_supplier AND s.properties_company_id=t.source_company_id AND s.history_digest=m->>'supplierHistoryDigest')
 OR NOT EXISTS(SELECT 1 FROM public.purchase_orders AS destination_purchase WHERE destination_purchase.id=t.destination_po_id
      AND destination_purchase.company_id=t.destination_company_id AND destination_purchase.voucher_id=original_vid
      AND destination_purchase.supplier_id=p.destination_supplier_id) THEN RETURN FALSE; END IF;
 SELECT COALESCE(v.effective_date,v.voucher_date) INTO original_day FROM public.vouchers v WHERE v.id=original_vid;
 IF original_day IS NULL OR (through_day IS NOT NULL AND original_day>through_day)
    OR public.properties_historical_signed_pair_ok(original_vid,t.destination_company_id,original_day,'Purchase',initial,'ledger',basis,'supplier',p.destination_supplier_id) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
 running:=initial; last_day:=original_day; seen:=ARRAY[original_vid];
 goods_running:=COALESCE((m#>>'{originalPo,itemsTotal}')::numeric,0);
 original_payer:=m#>>'{originalPo,freightPaidBy}';
 FOREACH field IN ARRAY fields LOOP
   charge_running:=array_append(charge_running,COALESCE((m->'originalPo'->>field)::numeric,0));
 END LOOP;
 FOR r IN SELECT * FROM public.intercompany_trade_revisions WHERE trade_id=trade_key ORDER BY revision_number LOOP
   IF r.revision_number<>next_version OR r.state<>'completed' OR r.kind<>'line_edit'
      OR r.evidence->>'historicalAdjustment' IS DISTINCT FROM 'true'
      OR COALESCE(r.evidence->>'requestFingerprint','') !~ '^[0-9a-f]{64}$'
      OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5
      OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8
      OR r.amount_before<>running OR r.amount_after<=0 OR r.posting_date<last_day
      OR (through_day IS NOT NULL AND r.posting_date>through_day) THEN RETURN FALSE; END IF;
   delta:=r.amount_after-r.amount_before; a:=abs(delta); ids:=r.posted_voucher_ids;
   adj:=r.evidence->'costAdjustment';
   IF adj IS NOT NULL THEN
     saw_v2:=TRUE;
     IF jsonb_typeof(adj) IS DISTINCT FROM 'object' OR adj->>'version' IS DISTINCT FROM '2'
       OR jsonb_typeof(adj->'before') IS DISTINCT FROM 'object' OR jsonb_typeof(adj->'after') IS DISTINCT FROM 'object'
       OR original_payer IS NULL OR original_payer NOT IN('supplier','parent')
       OR (adj->>'totalDelta')::numeric IS DISTINCT FROM delta THEN RETURN FALSE; END IF;
     goods_delta:=(adj->>'goodsDelta')::numeric; supplier_delta:=(adj->>'supplierDelta')::numeric; freight_delta:=(adj->>'freightDelta')::numeric;
     IF goods_delta IS NULL OR supplier_delta IS NULL OR freight_delta IS NULL OR supplier_delta+freight_delta<>delta
       OR goods_delta<>round(goods_delta,2) OR supplier_delta<>round(supplier_delta,2) OR freight_delta<>round(freight_delta,2) THEN RETURN FALSE; END IF;
     charge_delta:=0; idx:=0;
     FOREACH field IN ARRAY fields LOOP
       idx:=idx+1;
       prior_amount:=(adj->'before'->>field)::numeric; next_amount:=(adj->'after'->>field)::numeric;
       IF prior_amount IS DISTINCT FROM charge_running[idx] OR next_amount IS NULL OR next_amount<0 OR next_amount<>round(next_amount,2) THEN RETURN FALSE; END IF;
       IF field='freight' AND freight_delta IS DISTINCT FROM (CASE WHEN original_payer='parent' THEN next_amount-prior_amount ELSE 0 END) THEN RETURN FALSE; END IF;
       charge_delta:=charge_delta+(CASE WHEN field='discount' THEN prior_amount-next_amount ELSE next_amount-prior_amount END);
       charge_running[idx]:=next_amount;
     END LOOP;
     IF charge_delta IS DISTINCT FROM (adj->>'chargeDelta')::numeric OR charge_delta+goods_delta<>delta THEN RETURN FALSE; END IF;
     goods_running:=goods_running+goods_delta;
     IF goods_running<=0 OR goods_running+charge_running[1]+charge_running[2]+charge_running[3]+charge_running[4]-charge_running[5]+charge_running[6]<>r.amount_after THEN RETURN FALSE; END IF;
     IF original_payer='parent' AND adj->>'originalFreightAccountId' IS DISTINCT FROM m#>>'{periodicEvidence,freightAccountId}' THEN RETURN FALSE; END IF;
     IF original_payer='supplier' AND adj->>'originalFreightAccountId' IS NOT NULL THEN RETURN FALSE; END IF;
     IF cardinality(ids) IS DISTINCT FROM ((CASE WHEN supplier_delta<>0 THEN 1 ELSE 0 END)+(CASE WHEN freight_delta<>0 THEN 1 ELSE 0 END)+(CASE WHEN delta<>0 THEN 3 ELSE 0 END))
       OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>cardinality(ids) OR ids&&seen THEN RETURN FALSE; END IF;
     j:=1;
     IF supplier_delta<>0 THEN
       IF public.properties_historical_signed_pair_ok(ids[j],t.source_company_id,r.posting_date,'Journal',supplier_delta,'ledger',p.source_purchase_account_id,'supplier',external_supplier) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
       j:=j+1;
     END IF;
     IF freight_delta<>0 THEN
       freight_id:=(adj->>'freightAccountId')::integer; handover_id:=(adj->>'freightHandoverEventId')::integer;
       IF public.properties_freight_handover_ok(handover_id,t.id,freight_id) IS DISTINCT FROM TRUE
         OR NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events h WHERE h.id=handover_id AND (h.payload->>'effectiveDate')::date<=r.posting_date)
         OR public.properties_historical_signed_pair_ok(ids[j],t.source_company_id,r.posting_date,'Journal',freight_delta,'ledger',p.source_purchase_account_id,'ledger',freight_id) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
       j:=j+1;
     ELSIF adj->>'freightAccountId' IS NOT NULL OR adj->>'freightHandoverEventId' IS NOT NULL THEN RETURN FALSE; END IF;
     IF delta<>0 THEN
       IF public.properties_historical_signed_pair_ok(ids[j],t.source_company_id,r.posting_date,'Journal',delta,'ledger',p.source_receivable_account_id,'ledger',p.source_sales_account_id) IS DISTINCT FROM TRUE
         OR public.properties_historical_signed_pair_ok(ids[j+2],t.destination_company_id,r.posting_date,'Journal',delta,'ledger',basis,'supplier',p.destination_supplier_id) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
       cost_voucher:=ids[j+1];
       IF public.properties_historical_journal_ok(cost_voucher,t.source_company_id,r.posting_date,'Journal',2*a) IS DISTINCT FROM TRUE
         OR (SELECT count(*) FROM public.voucher_entries e WHERE e.voucher_id=cost_voucher)<>4 THEN RETURN FALSE; END IF;
       SELECT count(*) INTO matching FROM public.voucher_entries e WHERE e.voucher_id=cost_voucher AND e.supplier_id IS NULL
        AND ((delta>0 AND ((e.ledger_account_id IN(p.source_cost_account_id,p.source_sales_account_id) AND e.debit_amount=a AND COALESCE(e.credit_amount,0)=0)
          OR(e.ledger_account_id IN(p.source_purchase_account_id,p.source_cost_account_id) AND e.credit_amount=a AND COALESCE(e.debit_amount,0)=0)))
        OR(delta<0 AND ((e.ledger_account_id IN(p.source_purchase_account_id,p.source_cost_account_id) AND e.debit_amount=a AND COALESCE(e.credit_amount,0)=0)
          OR(e.ledger_account_id IN(p.source_cost_account_id,p.source_sales_account_id) AND e.credit_amount=a AND COALESCE(e.debit_amount,0)=0))));
       IF matching<>4 OR (SELECT count(DISTINCT (ledger_account_id,CASE WHEN debit_amount>0 THEN 'D' ELSE 'C' END)) FROM public.voucher_entries WHERE voucher_id=cost_voucher)<>4 THEN RETURN FALSE; END IF;
     END IF;
     seen:=seen||ids;
   ELSIF delta=0 THEN
     IF cardinality(ids)<>0 THEN RETURN FALSE; END IF;
   ELSE
     IF cardinality(ids)<>4 OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>4 OR ids&&seen THEN RETURN FALSE; END IF;
     IF public.properties_historical_signed_pair_ok(ids[1],t.source_company_id,r.posting_date,'Journal',delta,'ledger',p.source_purchase_account_id,'supplier',external_supplier) IS DISTINCT FROM TRUE
     OR public.properties_historical_signed_pair_ok(ids[2],t.source_company_id,r.posting_date,'Journal',delta,'ledger',p.source_receivable_account_id,'ledger',p.source_sales_account_id) IS DISTINCT FROM TRUE
     OR public.properties_historical_signed_pair_ok(ids[4],t.destination_company_id,r.posting_date,'Journal',delta,'ledger',basis,'supplier',p.destination_supplier_id) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
     cost_voucher:=ids[3];
     IF public.properties_historical_journal_ok(cost_voucher,t.source_company_id,r.posting_date,'Journal',2*a) IS DISTINCT FROM TRUE
       OR (SELECT count(*) FROM public.voucher_entries e WHERE e.voucher_id=cost_voucher)<>4 THEN RETURN FALSE; END IF;
     SELECT count(*) INTO matching FROM public.voucher_entries e WHERE e.voucher_id=cost_voucher AND e.supplier_id IS NULL
      AND ((delta>0 AND ((e.ledger_account_id IN(p.source_cost_account_id,p.source_sales_account_id) AND e.debit_amount=a AND COALESCE(e.credit_amount,0)=0)
         OR(e.ledger_account_id IN(p.source_purchase_account_id,p.source_cost_account_id) AND e.credit_amount=a AND COALESCE(e.debit_amount,0)=0)))
        OR(delta<0 AND ((e.ledger_account_id IN(p.source_purchase_account_id,p.source_cost_account_id) AND e.debit_amount=a AND COALESCE(e.credit_amount,0)=0)
         OR(e.ledger_account_id IN(p.source_cost_account_id,p.source_sales_account_id) AND e.credit_amount=a AND COALESCE(e.debit_amount,0)=0))));
     IF matching<>4 OR (SELECT count(DISTINCT (ledger_account_id,CASE WHEN debit_amount>0 THEN 'D' ELSE 'C' END)) FROM public.voucher_entries WHERE voucher_id=cost_voucher)<>4 THEN RETURN FALSE; END IF;
     seen:=seen||ids;
   END IF;
   IF adj IS NULL THEN goods_running:=goods_running+delta; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_key='ic-trade-revision:'||r.id
      AND e.event_type='linked-intercompany-cost-revision' AND e.source_company_id=t.source_company_id
      AND e.payload->>'requestFingerprint'=r.evidence->>'requestFingerprint'
      AND e.payload->'voucherIds'=to_jsonb(ids) AND e.payload->'costAdjustment' IS NOT DISTINCT FROM adj) THEN RETURN FALSE; END IF;
   running:=r.amount_after; last_day:=r.posting_date; next_version:=next_version+1;
 END LOOP;
 IF saw_v2 THEN
   FOR cost_purchase_row IN SELECT * FROM public.purchase_orders WHERE id IN(t.original_supplier_po_id,t.destination_po_id) LOOP
     IF cost_purchase_row.items_total IS DISTINCT FROM goods_running OR COALESCE(cost_purchase_row.freight,0)<>charge_running[1]
       OR COALESCE(cost_purchase_row.surcharge,0)<>charge_running[2] OR COALESCE(cost_purchase_row.fumigation,0)<>charge_running[3]
       OR COALESCE(cost_purchase_row.document_charges,0)<>charge_running[4] OR COALESCE(cost_purchase_row.discount,0)<>charge_running[5]
       OR COALESCE(cost_purchase_row.other_charges,0)<>charge_running[6] THEN RETURN FALSE; END IF;
   END LOOP;
   IF NOT EXISTS(SELECT 1 FROM public.containers c WHERE c.id=t.physical_container_id AND c.company_id=t.source_company_id
      AND c.items_total=goods_running AND c.charges_total=expected-goods_running AND c.grand_total=expected) THEN RETURN FALSE; END IF;
 END IF;
 RETURN running=expected AND next_version=t.version+1
    AND EXISTS(SELECT 1 FROM public.intercompany_import_batch_containers bc WHERE bc.trade_id=t.id AND bc.confirmed_landed_cost=expected);
END $function$;
