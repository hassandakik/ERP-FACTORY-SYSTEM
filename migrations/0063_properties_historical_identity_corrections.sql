-- Reviewed historical freight creditor and paired article corrections.
-- Keep original conversion, receipt, payment and invoice evidence immutable.

-- Account eligibility is a property of the stored rows; the cost-chain
-- verifier reruns it later under the receiving company's scope.
CREATE FUNCTION public.properties_freight_creditor_eligible(trade_key integer, account_key integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS (
   SELECT 1 FROM public.intercompany_trades t
   JOIN public.ledger_accounts a ON a.company_id=t.source_company_id AND a.id=account_key
   WHERE t.id=trade_key AND t.state='active' AND public.properties_historical_trade_origin(t.id)
     AND a.active AND a.deleted_at IS NULL AND a.account_type IN('Liability','Current Liability')
     AND NOT EXISTS(SELECT 1 FROM public.intercompany_relationship_policies p WHERE
       a.id IN(p.source_receivable_account_id,p.source_purchase_account_id,p.source_sales_account_id,
       p.source_cost_account_id,p.source_charge_accrual_account_id,p.destination_payable_account_id,p.destination_git_account_id))
     AND NOT EXISTS(SELECT 1 FROM public.intercompany_account_links l WHERE l.active AND a.id IN(l.source_ledger_account_id,l.dest_ledger_account_id))
     AND NOT EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs p WHERE a.id IN(p.left_ledger_account_id,p.right_ledger_account_id))
     AND NOT EXISTS(SELECT 1 FROM public.company_settings s WHERE s.parent_credit_account_id=a.id)
     AND NOT EXISTS(SELECT 1 FROM public.ledger_accounts c WHERE c.parent_id=a.id AND c.deleted_at IS NULL)
     AND NOT EXISTS(SELECT 1 FROM public.customers c WHERE c.ledger_account_id=a.id)
     AND NOT EXISTS(SELECT 1 FROM public.bank_accounts b WHERE b.linked_ledger_id=a.id)
     AND NOT EXISTS(SELECT 1 FROM public.user_company_roles u WHERE u.cash_account_id=a.id)
     AND NOT EXISTS(SELECT 1 FROM public.user_location_cash_accounts u WHERE u.cash_account_id=a.id)
 )
$fn$;

-- Interactive selection additionally requires the Properties company scope.
CREATE FUNCTION public.properties_freight_creditor_ok(trade_key integer, account_key integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS (SELECT 1 FROM public.intercompany_trades t WHERE t.id=trade_key
   AND public.erp_company_scope_matches(t.source_company_id))
   AND public.properties_freight_creditor_eligible(trade_key,account_key)
$fn$;

CREATE FUNCTION public.properties_historical_article_pair_ok(trade_key integer, correction jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS (
   SELECT 1 FROM public.intercompany_trades t
   JOIN public.intercompany_trade_line_links l ON l.trade_id=t.id AND l.id=(correction->>'lineLinkId')::integer
   JOIN public.stock_items a ON a.id=(correction->>'sourceBefore')::integer AND a.company_id=t.source_company_id
   JOIN public.stock_items b ON b.id=(correction->>'destinationBefore')::integer AND b.company_id=t.destination_company_id
   JOIN public.stock_items x ON x.id=(correction->>'sourceAfter')::integer AND x.company_id=t.source_company_id
   JOIN public.stock_items y ON y.id=(correction->>'destinationAfter')::integer AND y.company_id=t.destination_company_id
   WHERE t.id=trade_key AND t.state='active' AND public.properties_historical_trade_origin(t.id)
     AND public.erp_company_scope_matches(t.source_company_id) AND public.erp_company_scope_matches(t.destination_company_id)
     AND l.source_line_id=(correction->>'sourceId')::integer AND l.destination_line_id=(correction->>'destId')::integer
     AND l.original_po_line_id=l.destination_line_id
     AND x.active AND y.active AND x.deleted_at IS NULL AND y.deleted_at IS NULL
     AND length(btrim(x.code))>0 AND length(btrim(y.code))>0 AND length(btrim(x.name))>0 AND length(btrim(y.name))>0
     AND length(btrim(x.uom))>0 AND lower(btrim(x.uom))=lower(btrim(y.uom))
     AND lower(btrim(a.uom))=lower(btrim(x.uom)) AND lower(btrim(b.uom))=lower(btrim(y.uom))
     AND y.name=correction->>'nameAfter' AND length(btrim(coalesce(correction->>'nameBefore','')))>0
     AND ((lower(btrim(x.code))=lower(btrim(y.code)) AND lower(btrim(x.name))=lower(btrim(y.name)))
       OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e
         WHERE e.event_type='properties-historical-stock-source-identity' AND e.source_company_id=t.source_company_id
           AND e.payload->>'propertiesCompanyId'=t.source_company_id::text
           AND e.payload->>'erpCompanyId'=t.destination_company_id::text
           AND e.payload->>'propertiesStockItemId'=x.id::text AND e.payload->>'erpStockItemId'=y.id::text
           AND lower(btrim(e.payload#>>'{original,uom}'))=lower(btrim(y.uom))))
 )
$fn$;

CREATE FUNCTION public.properties_historical_article_change_ok(trade_key integer, line_key integer,
 old_item integer, new_item integer, old_name text, new_name text)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT public.ic_edit_scope_matches(trade_key) AND EXISTS (
   SELECT 1 FROM public.intercompany_trade_revisions r
   JOIN public.intercompany_trade_line_links l ON l.trade_id=r.trade_id
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.evidence->'articleCorrections','[]'::jsonb)) c
   WHERE r.id=nullif(current_setting('erp.ic_edit_revision',true),'')::bigint AND r.trade_id=trade_key
     AND r.kind='line_edit' AND r.state='posting' AND r.evidence->>'historicalAdjustment'='true'
     AND (c->>'lineLinkId')::integer=l.id AND c->>'nameBefore'=old_name AND c->>'nameAfter'=new_name
     AND ((line_key=l.source_line_id AND (c->>'sourceBefore')::integer=old_item AND (c->>'sourceAfter')::integer=new_item)
       OR (line_key=l.destination_line_id AND (c->>'destinationBefore')::integer=old_item AND (c->>'destinationAfter')::integer=new_item))
     AND public.properties_historical_article_pair_ok(trade_key,c)
 )
$fn$;

CREATE FUNCTION public.properties_historical_article_revision_ok(trade_key integer, corrections jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT CASE WHEN jsonb_typeof(corrections) IS DISTINCT FROM 'array' THEN FALSE ELSE
   jsonb_array_length(corrections)>0 AND jsonb_array_length(corrections)<=3000
   AND jsonb_array_length(corrections)=(SELECT count(DISTINCT c->>'lineLinkId') FROM jsonb_array_elements(corrections) c)
   AND NOT EXISTS (
     SELECT 1 FROM jsonb_array_elements(corrections) c
     WHERE public.properties_historical_article_pair_ok(trade_key,c) IS DISTINCT FROM TRUE
       OR NOT EXISTS (
         SELECT 1 FROM public.intercompany_trade_line_links l
         JOIN public.po_line_items a ON a.id=l.source_line_id
         JOIN public.po_line_items b ON b.id=l.destination_line_id
         WHERE l.trade_id=trade_key AND l.id=(c->>'lineLinkId')::integer
           AND a.stock_item_id=(c->>'sourceAfter')::integer AND b.stock_item_id=(c->>'destinationAfter')::integer
           AND a.item_name=c->>'nameAfter' AND b.item_name=c->>'nameAfter'
           AND a.quantity=b.quantity AND a.rate=b.rate AND a.line_total=b.line_total
       )
   ) END
$fn$;

CREATE OR REPLACE FUNCTION public.intercompany_block_legacy_po_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE old_po_id INTEGER; protected_trade_id INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'po_line_items' THEN
    old_po_id := CASE WHEN TG_OP='INSERT' THEN NEW.po_id ELSE OLD.po_id END;
  ELSE
    old_po_id := CASE WHEN TG_OP='INSERT' THEN NEW.id ELSE OLD.id END;
  END IF;
  SELECT t.id INTO protected_trade_id FROM intercompany_trades t
   WHERE t.state='active' AND (t.destination_po_id=old_po_id OR t.original_supplier_po_id=old_po_id)
   UNION
   SELECT t.id FROM intercompany_trade_source_pos l
   JOIN intercompany_trades t ON t.id=l.trade_id
   WHERE t.state='active' AND l.source_po_id=old_po_id LIMIT 1;
  IF protected_trade_id IS NOT NULL THEN
    IF TG_OP <> 'UPDATE' OR NOT ic_edit_scope_matches(protected_trade_id) THEN
      RAISE EXCEPTION 'Linked intercompany purchase orders require the Phase 3 synchronized editing workflow';
    END IF;
    IF TG_TABLE_NAME = 'po_line_items' THEN
      IF public.properties_historical_trade_origin(protected_trade_id) THEN
        -- Reviewed historical article correction (identity and description).
        IF (NEW.stock_item_id IS DISTINCT FROM OLD.stock_item_id OR NEW.item_name IS DISTINCT FROM OLD.item_name)
          AND public.properties_historical_article_change_ok(protected_trade_id,OLD.id,OLD.stock_item_id,NEW.stock_item_id,OLD.item_name,NEW.item_name) IS DISTINCT FROM TRUE THEN
          RAISE EXCEPTION 'Historical article identity requires a verified paired revision';
        END IF;
      ELSIF NEW.stock_item_id IS DISTINCT FROM OLD.stock_item_id
        AND NOT public.linked_import_product_write_ok(protected_trade_id,OLD.id,OLD.stock_item_id,NEW.stock_item_id,OLD.item_name,NEW.item_name)
      THEN
        -- 0059: paired product replacement on an open imported linked PO.
        RAISE EXCEPTION 'Product identity requires a verified paired replacement';
      END IF;
      IF NEW.po_id IS DISTINCT FROM OLD.po_id OR
        (to_jsonb(NEW) - ARRAY['quantity','rate','line_total','item_name','stock_item_id']::text[])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['quantity','rate','line_total','item_name','stock_item_id']::text[])
      THEN
        RAISE EXCEPTION 'Only synchronized linked PO line pricing and verified product fields can change';
      END IF;
    ELSE
      IF (to_jsonb(NEW) - ARRAY['items_total','freight','surcharge','fumigation','document_charges',
                                'discount','other_charges','charges_edited']::text[])
         IS DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['items_total','freight','surcharge','fumigation','document_charges',
                                'discount','other_charges','charges_edited']::text[]) THEN
         RAISE EXCEPTION 'Only synchronized PO cost fields can change';
      END IF;
    END IF;
  END IF;
  -- Guard the new po_id too; moving unrelated lines INTO a linked PO is never legal.
  IF TG_TABLE_NAME='po_line_items' THEN
    IF TG_OP='UPDATE' THEN
      IF NEW.po_id IS DISTINCT FROM OLD.po_id THEN
        IF EXISTS (SELECT 1 FROM intercompany_trades t WHERE t.state='active'
           AND (t.destination_po_id=NEW.po_id OR t.original_supplier_po_id=NEW.po_id))
          OR EXISTS (SELECT 1 FROM intercompany_trade_source_pos l JOIN intercompany_trades t ON t.id=l.trade_id
                     WHERE t.state='active' AND l.source_po_id=NEW.po_id) THEN
          RAISE EXCEPTION 'Cannot move PO line into a linked intercompany purchase order';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_revision()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
 IF TG_OP<>'INSERT' AND public.properties_historical_trade_origin(OLD.trade_id) THEN
   IF TG_OP='DELETE' OR OLD.state='completed' THEN RAISE EXCEPTION 'Completed historical cost revisions are immutable'; END IF;
   IF NEW.trade_id<>OLD.trade_id OR (to_jsonb(NEW)-ARRAY['state','completed_at','posted_voucher_ids','amount_after']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['state','completed_at','posted_voucher_ids','amount_after']) THEN RAISE EXCEPTION 'Historical revision evidence cannot change'; END IF;
 END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_trade_origin(NEW.trade_id) AND (NEW.kind<>'line_edit' OR NEW.evidence->>'historicalAdjustment' IS DISTINCT FROM 'true') THEN
   RAISE EXCEPTION 'Historical PO requires dedicated reviewed adjustment';
 END IF;
 IF TG_OP='UPDATE' AND NEW.state='completed' AND NEW.evidence ? 'articleCorrections'
   AND public.properties_historical_article_revision_ok(NEW.trade_id,NEW.evidence->'articleCorrections') IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Both corrected historical article identities must reconcile before completing the revision';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;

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
  saw_v3 boolean:=FALSE; effective_payer text; new_payer text; effective_freight_id integer; new_freight_id integer;
  original_successor integer; original_handover integer; old_freight numeric; leg_count integer; leg_mismatch boolean; leg_record RECORD;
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
   IF saw_v3 AND (adj->>'version') IS DISTINCT FROM '3' THEN RETURN FALSE; END IF;
   IF adj IS NOT NULL THEN
     saw_v2:=TRUE;
     IF jsonb_typeof(adj) IS DISTINCT FROM 'object' OR COALESCE(adj->>'version','') NOT IN ('2','3')
       OR jsonb_typeof(adj->'before') IS DISTINCT FROM 'object' OR jsonb_typeof(adj->'after') IS DISTINCT FROM 'object'
       OR original_payer IS NULL OR original_payer NOT IN('supplier','parent')
       OR (adj->>'totalDelta')::numeric IS DISTINCT FROM delta THEN RETURN FALSE; END IF;
     goods_delta:=(adj->>'goodsDelta')::numeric; supplier_delta:=(adj->>'supplierDelta')::numeric; freight_delta:=(adj->>'freightDelta')::numeric;
     IF goods_delta IS NULL OR supplier_delta IS NULL OR freight_delta IS NULL OR supplier_delta+freight_delta<>delta
       OR goods_delta<>round(goods_delta,2) OR supplier_delta<>round(supplier_delta,2) OR freight_delta<>round(freight_delta,2) THEN RETURN FALSE; END IF;
     old_freight:=charge_running[1];
     charge_delta:=0; idx:=0;
     FOREACH field IN ARRAY fields LOOP
       idx:=idx+1;
       prior_amount:=(adj->'before'->>field)::numeric; next_amount:=(adj->'after'->>field)::numeric;
       IF prior_amount IS DISTINCT FROM charge_running[idx] OR next_amount IS NULL OR next_amount<0 OR next_amount<>round(next_amount,2) THEN RETURN FALSE; END IF;
       IF field='freight' AND adj->>'version'='2' AND freight_delta IS DISTINCT FROM (CASE WHEN original_payer='parent' THEN next_amount-prior_amount ELSE 0 END) THEN RETURN FALSE; END IF;
       charge_delta:=charge_delta+(CASE WHEN field='discount' THEN prior_amount-next_amount ELSE next_amount-prior_amount END);
       charge_running[idx]:=next_amount;
     END LOOP;
     IF charge_delta IS DISTINCT FROM (adj->>'chargeDelta')::numeric OR charge_delta+goods_delta<>delta THEN RETURN FALSE; END IF;
     goods_running:=goods_running+goods_delta;
     IF goods_running<=0 OR goods_running+charge_running[1]+charge_running[2]+charge_running[3]+charge_running[4]-charge_running[5]+charge_running[6]<>r.amount_after THEN RETURN FALSE; END IF;
     IF original_payer='parent' AND adj->>'originalFreightAccountId' IS DISTINCT FROM m#>>'{periodicEvidence,freightAccountId}' THEN RETURN FALSE; END IF;
     IF original_payer='supplier' AND adj->>'originalFreightAccountId' IS NOT NULL THEN RETURN FALSE; END IF;
     IF adj->>'version'='3' THEN
       IF NOT saw_v3 THEN
         effective_payer:=original_payer;
         original_successor:=(adj->>'originalSuccessorAccountId')::integer;
         original_handover:=(adj->>'freightHandoverEventId')::integer;
         IF original_payer='parent' THEN
           IF public.properties_freight_handover_ok(original_handover,t.id,original_successor) IS DISTINCT FROM TRUE
             OR NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events h WHERE h.id=original_handover AND (h.payload->>'effectiveDate')::date<=r.posting_date)
             THEN RETURN FALSE; END IF;
           effective_freight_id:=original_successor;
         ELSIF original_successor IS NOT NULL OR original_handover IS NOT NULL THEN RETURN FALSE;
         END IF;
       END IF;
       IF (adj->>'originalSuccessorAccountId')::integer IS DISTINCT FROM original_successor
         OR (adj->>'freightHandoverEventId')::integer IS DISTINCT FROM original_handover
         OR adj->'payerBefore' IS DISTINCT FROM jsonb_build_object('payer',effective_payer,'accountId',effective_freight_id) THEN RETURN FALSE; END IF;
       new_payer:=adj#>>'{payerAfter,payer}';
       new_freight_id:=(adj#>>'{payerAfter,accountId}')::integer;
       IF new_payer IS NULL OR new_payer NOT IN('supplier','parent')
         OR (new_payer='supplier') IS DISTINCT FROM (new_freight_id IS NULL)
         OR adj->'payerAfter' IS DISTINCT FROM jsonb_build_object('payer',new_payer,'accountId',new_freight_id)
         OR (effective_freight_id IS NOT NULL AND public.properties_freight_creditor_eligible(t.id,effective_freight_id) IS DISTINCT FROM TRUE)
         OR (new_freight_id IS NOT NULL AND public.properties_freight_creditor_eligible(t.id,new_freight_id) IS DISTINCT FROM TRUE)
         OR ((adj->'payerBefore' IS DISTINCT FROM adj->'payerAfter') AND adj->>'confirmedUnpaidFreight' IS DISTINCT FROM 'true')
         OR freight_delta IS DISTINCT FROM ((CASE WHEN new_payer='parent' THEN charge_running[1] ELSE 0 END)-
              (CASE WHEN effective_payer='parent' THEN old_freight ELSE 0 END))
         OR jsonb_typeof(adj->'freightLegs') IS DISTINCT FROM 'array' THEN RETURN FALSE; END IF;
       leg_count:=jsonb_array_length(adj->'freightLegs');
       IF leg_count>2 THEN RETURN FALSE; END IF;
       WITH expected_legs AS (
         SELECT account_id,sum(amount) amount FROM (
           SELECT effective_freight_id account_id,-old_freight amount WHERE effective_payer='parent'
           UNION ALL SELECT new_freight_id,charge_running[1] WHERE new_payer='parent'
         ) q GROUP BY account_id HAVING sum(amount)<>0
       ), actual_legs AS (
         SELECT (x->>'accountId')::integer account_id,(x->>'amount')::numeric amount
         FROM jsonb_array_elements(adj->'freightLegs') x
       )
       SELECT EXISTS((SELECT * FROM expected_legs EXCEPT ALL SELECT * FROM actual_legs)
          UNION ALL (SELECT * FROM actual_legs EXCEPT ALL SELECT * FROM expected_legs)) INTO leg_mismatch;
       IF leg_mismatch THEN RETURN FALSE; END IF;
       saw_v3:=TRUE;
     ELSE
       leg_count:=CASE WHEN freight_delta<>0 THEN 1 ELSE 0 END;
     END IF;
     IF cardinality(ids) IS DISTINCT FROM ((CASE WHEN supplier_delta<>0 THEN 1 ELSE 0 END)+leg_count+(CASE WHEN delta<>0 THEN 3 ELSE 0 END))
       OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>cardinality(ids) OR ids&&seen THEN RETURN FALSE; END IF;
     j:=1;
     IF supplier_delta<>0 THEN
       IF public.properties_historical_signed_pair_ok(ids[j],t.source_company_id,r.posting_date,'Journal',supplier_delta,'ledger',p.source_purchase_account_id,'supplier',external_supplier) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
       j:=j+1;
     END IF;
     IF adj->>'version'='3' THEN
       FOR leg_record IN SELECT (x->>'accountId')::integer account_id,(x->>'amount')::numeric amount
         FROM jsonb_array_elements(adj->'freightLegs') x ORDER BY (x->>'accountId')::integer LOOP
         IF public.properties_historical_signed_pair_ok(ids[j],t.source_company_id,r.posting_date,'Journal',leg_record.amount,
             'ledger',p.source_purchase_account_id,'ledger',leg_record.account_id) IS DISTINCT FROM TRUE
           OR NOT EXISTS(SELECT 1 FROM public.accounting_posting_requests marker
             WHERE marker.company_id=t.source_company_id AND marker.voucher_id=ids[j]
               AND marker.source_type='ic-historical-cost-v3-freight-'||leg_record.account_id
               AND marker.source_id=r.id::text
               AND marker.idempotency_key='ic-historical-cost-v3-freight-'||leg_record.account_id||':'||r.id)
           THEN RETURN FALSE; END IF;
         j:=j+1;
       END LOOP;
       effective_payer:=new_payer; effective_freight_id:=new_freight_id;
     ELSIF freight_delta<>0 THEN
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
      AND e.payload->'voucherIds'=to_jsonb(ids) AND e.payload->'costAdjustment' IS NOT DISTINCT FROM adj
      AND e.payload->'articleCorrections' IS NOT DISTINCT FROM r.evidence->'articleCorrections') THEN RETURN FALSE; END IF;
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

CREATE FUNCTION public.properties_validate_historical_identity_revision()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE expected numeric;
BEGIN
 IF NEW.state='completed' AND public.properties_historical_trade_origin(NEW.trade_id)
   AND (NEW.evidence ? 'articleCorrections' OR NEW.evidence#>>'{costAdjustment,version}'='3') THEN
   SELECT confirmed_landed_cost INTO expected FROM public.intercompany_import_batch_containers WHERE trade_id=NEW.trade_id;
   IF public.properties_historical_cost_chain_ok(NEW.trade_id,NULL::date,expected) IS DISTINCT FROM TRUE THEN
     RAISE EXCEPTION 'Historical identity and freight correction must reconcile to the complete cost chain';
   END IF;
 END IF;
 RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER properties_historical_identity_revision_chain AFTER UPDATE ON public.intercompany_trade_revisions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.properties_validate_historical_identity_revision();
