-- Phase 4: documented historical goods-cost revisions. No live data changes.
CREATE FUNCTION public.properties_historical_journal_ok(vid integer,owner integer,booked date,kind text,amount numeric)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS(SELECT 1 FROM public.vouchers v WHERE v.id=vid AND v.company_id=owner AND v.voucher_type=kind
   AND v.currency='USD' AND v.deleted_at IS NULL AND NOT v.optional AND v.reversal_of_voucher_id IS NULL
   AND v.total_amount=amount AND (booked IS NULL OR COALESCE(v.effective_date,v.voucher_date)=booked))
 AND NOT EXISTS(SELECT 1 FROM public.vouchers rv WHERE rv.reversal_of_voucher_id=vid AND NOT rv.optional AND rv.deleted_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id=vid AND
   (e.company_id<>owner OR e.bank_account_id IS NOT NULL OR e.fixed_asset_id IS NOT NULL OR e.employee_id IS NOT NULL OR e.customer_id IS NOT NULL OR e.factory_supplier_id IS NOT NULL
    OR (e.transaction_currency IS NOT NULL AND e.transaction_currency<>'USD')
    OR COALESCE(e.base_debit_amount,e.debit_amount,0)<>COALESCE(e.debit_amount,0)
    OR COALESCE(e.base_credit_amount,e.credit_amount,0)<>COALESCE(e.credit_amount,0)
    OR ((e.ledger_account_id IS NULL)=(e.supplier_id IS NULL))))
$fn$;
CREATE FUNCTION public.properties_historical_signed_pair_ok(vid integer,owner integer,booked date,kind text,delta numeric,debit_kind text,debit_id integer,credit_kind text,credit_id integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT delta<>0 AND debit_id IS NOT NULL AND credit_id IS NOT NULL
 AND public.properties_historical_journal_ok(vid,owner,booked,kind,abs(delta))
 AND CASE WHEN delta>0 THEN public.ic_phase5_exact_cancel_journal(vid,debit_kind,debit_id,credit_kind,credit_id,delta)
 ELSE public.ic_phase5_exact_cancel_journal(vid,credit_kind,credit_id,debit_kind,debit_id,-delta) END
$fn$;
CREATE FUNCTION public.properties_historical_cost_chain_ok(trade_key integer,through_day date,expected numeric)
RETURNS boolean LANGUAGE plpgsql STABLE AS $fn$
DECLARE t RECORD; p RECORD; m jsonb; r RECORD; initial numeric; running numeric; delta numeric; a numeric;
  basis integer; original_vid integer; external_supplier integer; original_day date; last_day date; next_version integer:=2;
  ids integer[]; seen integer[]; cost_voucher integer; matching integer;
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
 SELECT po.supplier_id INTO external_supplier FROM public.purchase_orders po WHERE po.id=t.original_supplier_po_id AND po.company_id=t.source_company_id;
 IF external_supplier IS NULL OR NOT EXISTS(SELECT 1 FROM public.properties_supplier_aliases s WHERE s.source_supplier_id=(m#>>'{originalPo,supplierId}')::integer
      AND s.target_supplier_id=external_supplier AND s.properties_company_id=t.source_company_id AND s.history_digest=m->>'supplierHistoryDigest')
 OR NOT EXISTS(SELECT 1 FROM public.purchase_orders po WHERE po.id=t.destination_po_id
      AND po.company_id=t.destination_company_id AND po.voucher_id=original_vid AND po.supplier_id=p.destination_supplier_id) THEN RETURN FALSE; END IF;
 SELECT COALESCE(v.effective_date,v.voucher_date) INTO original_day FROM public.vouchers v WHERE v.id=original_vid;
 IF original_day IS NULL OR (through_day IS NOT NULL AND original_day>through_day)
    OR public.properties_historical_signed_pair_ok(original_vid,t.destination_company_id,original_day,'Purchase',initial,'ledger',basis,'supplier',p.destination_supplier_id) IS DISTINCT FROM TRUE THEN RETURN FALSE; END IF;
 running:=initial; last_day:=original_day; seen:=ARRAY[original_vid];
 FOR r IN SELECT * FROM public.intercompany_trade_revisions WHERE trade_id=trade_key ORDER BY revision_number LOOP
   IF r.revision_number<>next_version OR r.state<>'completed' OR r.kind<>'line_edit'
      OR r.evidence->>'historicalAdjustment' IS DISTINCT FROM 'true'
      OR COALESCE(r.evidence->>'requestFingerprint','') !~ '^[0-9a-f]{64}$'
      OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5
      OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8
      OR r.amount_before<>running OR r.amount_after<=0 OR r.posting_date<last_day
      OR (through_day IS NOT NULL AND r.posting_date>through_day) THEN RETURN FALSE; END IF;
   delta:=r.amount_after-r.amount_before; a:=abs(delta); ids:=r.posted_voucher_ids;
   IF delta=0 THEN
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
   IF NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_key='ic-trade-revision:'||r.id
      AND e.event_type='linked-intercompany-cost-revision' AND e.source_company_id=t.source_company_id
      AND e.payload->>'requestFingerprint'=r.evidence->>'requestFingerprint'
      AND e.payload->'voucherIds'=to_jsonb(ids)) THEN RETURN FALSE; END IF;
   running:=r.amount_after; last_day:=r.posting_date; next_version:=next_version+1;
 END LOOP;
 RETURN running=expected AND next_version=t.version+1
    AND EXISTS(SELECT 1 FROM public.intercompany_import_batch_containers bc WHERE bc.trade_id=t.id AND bc.confirmed_landed_cost=expected);
END $fn$;
CREATE FUNCTION public.properties_historical_trade_origin(tid integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS(SELECT 1 FROM public.intercompany_import_batch_containers bc JOIN public.intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=tid AND b.origin_kind='historical-po')
$fn$;
CREATE FUNCTION public.properties_guard_historical_revision()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP<>'INSERT' AND public.properties_historical_trade_origin(OLD.trade_id) THEN
   IF TG_OP='DELETE' OR OLD.state='completed' THEN RAISE EXCEPTION 'Completed historical cost revisions are immutable'; END IF;
   IF NEW.trade_id<>OLD.trade_id OR (to_jsonb(NEW)-ARRAY['state','completed_at','posted_voucher_ids','amount_after']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['state','completed_at','posted_voucher_ids','amount_after']) THEN RAISE EXCEPTION 'Historical revision evidence cannot change'; END IF;
 END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_trade_origin(NEW.trade_id) AND (NEW.kind<>'line_edit' OR NEW.evidence->>'historicalAdjustment' IS DISTINCT FROM 'true') THEN
   RAISE EXCEPTION 'Historical PO requires dedicated reviewed adjustment';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_historical_revision_guard BEFORE INSERT OR UPDATE OR DELETE ON public.intercompany_trade_revisions
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_revision();
CREATE FUNCTION public.properties_historical_posted_voucher(vid integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT vid IS NOT NULL AND (EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
    AND e.payload#>'{manifest,postedVoucherIds}' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.state='completed' AND vid=ANY(r.posted_voucher_ids) AND public.properties_historical_trade_origin(r.trade_id)))
$fn$;
CREATE FUNCTION public.properties_guard_historical_posted_voucher()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_historical_posted_voucher_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_posted_voucher();
CREATE FUNCTION public.properties_guard_historical_posted_entry()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.voucher_id) THEN RAISE EXCEPTION 'Historical conversion/adjustment entries are immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.voucher_id) THEN RAISE EXCEPTION 'Cannot append to historical conversion/adjustment voucher'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_historical_posted_entry_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_posted_entry();

CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
DECLARE t RECORD; p RECORD; v RECORD; l RECORD; a RECORD; actual NUMERIC(20,2); n INTEGER;
DECLARE origin TEXT; historic_mode TEXT; historic_basis_id INTEGER;
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Confirmed intercompany receipt cannot be edited or deleted'; END IF;
  SELECT * INTO t FROM intercompany_trades WHERE id=NEW.trade_id;
  SELECT b.origin_kind INTO origin FROM intercompany_import_batch_containers bc JOIN intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=NEW.trade_id;
  IF origin='historical-po' THEN
    SELECT e.payload#>>'{manifest,periodicEvidence,mode}', (e.payload#>>'{manifest,periodicEvidence,purchaseAccountId}')::integer INTO historic_mode,historic_basis_id FROM intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted' AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
    IF NOT FOUND THEN RAISE EXCEPTION 'Historical receipt requires original conversion provenance'; END IF;
  END IF;
  SELECT * INTO p FROM intercompany_relationship_policies WHERE id=NEW.relationship_id;
  SELECT * INTO v FROM vouchers WHERE id=NEW.receipt_voucher_id;
  SELECT * INTO l FROM locations WHERE id=NEW.location_id;
  SELECT * INTO a FROM ledger_accounts WHERE id=NEW.inventory_account_id;
  IF t.id IS NULL OR l.id IS NULL OR a.id IS NULL OR t.state<>'active' OR t.relationship_id<>NEW.relationship_id
     OR t.destination_company_id<>NEW.destination_company_id
     OR p.id IS NULL OR p.destination_git_account_id<>NEW.git_account_id
     OR l.company_id<>NEW.destination_company_id OR l.deleted_at IS NOT NULL
     OR a.company_id<>NEW.destination_company_id OR a.code<>'INVENTORY'
     OR a.account_type NOT IN ('Asset','Current Asset') OR a.deleted_at IS NOT NULL
     OR a.active IS DISTINCT FROM TRUE OR NEW.inventory_account_id=NEW.git_account_id
     OR l.active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Intercompany destination receipt ownership, inventory account or journal mismatch';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM containers c WHERE c.id=t.physical_container_id
        AND c.company_id=t.source_company_id AND c.status='OTW' AND c.offload_date IS NULL)
     OR NOT EXISTS (SELECT 1 FROM intercompany_import_batch_containers b
        WHERE b.trade_id=NEW.trade_id AND b.confirmed_landed_cost=NEW.landed_cost) THEN
    RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';
  END IF;
  IF NEW.accounting_basis='historical-periodic' THEN
    -- Only a verified historical periodic conversion may have a receipt
    -- without GL. The original linked purchase already holds Purchases.
    IF origin IS DISTINCT FROM 'historical-po' OR (historic_mode IS NULL OR historic_mode NOT IN ('legacy-periodic','legacy-subsidiary-periodic'))
       OR historic_basis_id IS NULL OR NEW.receipt_voucher_id IS NOT NULL
       OR EXISTS(SELECT 1 FROM gl_inventory_cutovers WHERE company_id=NEW.destination_company_id)
       OR EXISTS(SELECT 1 FROM fiscal_period_closures WHERE company_id=NEW.destination_company_id AND status='CLOSED'
         AND period_start_date<=NEW.posting_date AND period_end_date>=NEW.posting_date)
       OR NOT EXISTS(SELECT 1 FROM ledger_accounts x WHERE x.id=historic_basis_id AND x.company_id=NEW.destination_company_id
         AND x.code='PURCHASES' AND x.active AND x.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Periodic historical receipt has no verified unchanged accounting basis';
    END IF;
    IF NOT public.properties_historical_cost_chain_ok(NEW.trade_id,NEW.posting_date,NEW.landed_cost) THEN
      RAISE EXCEPTION 'Periodic historical receipt requires verified original and revised Purchases/supplier postings';
    END IF;
    RETURN NEW;
  END IF;
  IF origin='historical-po' AND NOT public.properties_historical_cost_chain_ok(NEW.trade_id,NEW.posting_date,NEW.landed_cost) THEN
    RAISE EXCEPTION 'Historical GIT receipt requires verified original and revised accounting basis';
  END IF;
  IF NEW.accounting_basis<>'git' OR (origin='historical-po' AND historic_mode IS NOT NULL) OR v.id IS NULL
     OR v.company_id<>NEW.destination_company_id OR v.voucher_type<>'Journal' OR v.optional
     OR v.deleted_at IS NOT NULL OR v.total_amount<>NEW.landed_cost THEN
    RAISE EXCEPTION 'GIT receipt requires its own actual inventory/GIT journal';
  END IF;
  SELECT COUNT(*) INTO n FROM voucher_entries WHERE voucher_id=v.id;
  SELECT COALESCE(SUM(debit_amount),0) INTO actual FROM voucher_entries
    WHERE voucher_id=v.id AND ledger_account_id=NEW.inventory_account_id
      AND bank_account_id IS NULL AND supplier_id IS NULL AND COALESCE(credit_amount,0)=0;
  IF n<>2 OR actual<>NEW.landed_cost OR NOT EXISTS (
       SELECT 1 FROM voucher_entries WHERE voucher_id=v.id
         AND ledger_account_id=NEW.git_account_id AND credit_amount=NEW.landed_cost
         AND COALESCE(debit_amount,0)=0 AND bank_account_id IS NULL AND supplier_id IS NULL
     ) THEN
    RAISE EXCEPTION 'Destination stock receipt must have the exact inventory/GIT voucher legs';
  END IF;
  RETURN NEW;
END $fn$;


CREATE OR REPLACE FUNCTION public.ic_phase5_cancellation_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
DECLARE t RECORD; p RECORD; v1 RECORD; v2 RECORD; v3 RECORD;
DECLARE origin TEXT; historic_mode TEXT; basis_id INTEGER;
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Intercompany cancellation evidence cannot be modified'; END IF;
  IF current_setting('erp.ic_phase5_cancel',true) IS DISTINCT FROM NEW.trade_id::text THEN
    RAISE EXCEPTION 'Cancellation evidence requires the same atomic cancellation transaction';
  END IF;
  SELECT * INTO t FROM intercompany_trades WHERE id=NEW.trade_id;
  SELECT * INTO p FROM intercompany_relationship_policies WHERE id=NEW.relationship_id;
  SELECT * INTO v1 FROM vouchers WHERE id=NEW.source_sale_reversal_voucher_id;
  SELECT * INTO v2 FROM vouchers WHERE id=NEW.source_cost_reversal_voucher_id;
  SELECT * INTO v3 FROM vouchers WHERE id=NEW.destination_git_reversal_voucher_id;
  IF t.id IS NULL OR p.id IS NULL OR t.state<>'active' OR t.version<>NEW.expected_version
    OR t.relationship_id<>NEW.relationship_id
    OR t.source_company_id<>NEW.source_company_id OR t.destination_company_id<>NEW.destination_company_id
    OR v1.id IS NULL OR v2.id IS NULL OR v3.id IS NULL
    OR v1.id=v2.id OR v1.id=v3.id OR v2.id=v3.id
    OR v1.company_id<>NEW.source_company_id OR v2.company_id<>NEW.source_company_id
    OR v3.company_id<>NEW.destination_company_id
    OR v1.voucher_type<>'Journal' OR v2.voucher_type<>'Journal' OR v3.voucher_type<>'Journal'
    OR v1.deleted_at IS NOT NULL OR v2.deleted_at IS NOT NULL OR v3.deleted_at IS NOT NULL
    OR v1.total_amount<>NEW.landed_cost OR v2.total_amount<>NEW.landed_cost
    OR v3.total_amount<>NEW.landed_cost
    OR p.source_receivable_account_id IS NULL OR p.source_sales_account_id IS NULL
    OR p.source_cost_account_id IS NULL OR p.source_purchase_account_id IS NULL
    OR p.destination_git_account_id IS NULL OR p.destination_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Cancellation requires exact original-pair balanced voucher evidence';
  END IF;
  basis_id := p.destination_git_account_id;
  SELECT b.origin_kind INTO origin FROM intercompany_import_batch_containers bc JOIN intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=t.id;
  IF origin='historical-po' THEN
    SELECT e.payload#>>'{manifest,periodicEvidence,mode}' INTO historic_mode FROM intercompany_audit_events e
      WHERE e.event_type='properties-historical-otw-converted' AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id
        AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
    IF NOT FOUND THEN RAISE EXCEPTION 'Historical cancellation requires original conversion provenance'; END IF;
    IF historic_mode IS NOT NULL THEN
      IF historic_mode NOT IN ('legacy-periodic','legacy-subsidiary-periodic') OR
         EXISTS(SELECT 1 FROM gl_inventory_cutovers WHERE company_id=NEW.destination_company_id) THEN
        RAISE EXCEPTION 'Historical cancellation accounting basis requires reconciliation';
      END IF;
      SELECT (e.payload#>>'{manifest,periodicEvidence,purchaseAccountId}')::integer INTO basis_id
        FROM intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
        AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
      IF basis_id IS NULL OR NOT EXISTS(SELECT 1 FROM ledger_accounts a WHERE a.id=basis_id AND a.company_id=NEW.destination_company_id
         AND a.code='PURCHASES' AND a.active AND a.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Historical cancellation requires original periodic Purchases account';
      END IF;
    END IF;
  END IF;
  IF origin='historical-po' AND NOT public.properties_historical_cost_chain_ok(NEW.trade_id,NEW.posting_date,NEW.landed_cost) THEN
    RAISE EXCEPTION 'Historical cancellation requires verified original and revised accounting basis';
  END IF;
  IF NOT ic_phase5_exact_cancel_journal(v1.id,'ledger',p.source_sales_account_id,
      'ledger',p.source_receivable_account_id,NEW.landed_cost)
    OR NOT ic_phase5_exact_cancel_journal(v2.id,'ledger',p.source_purchase_account_id,
      'ledger',p.source_cost_account_id,NEW.landed_cost)
    OR NOT ic_phase5_exact_cancel_journal(v3.id,'supplier',p.destination_supplier_id,
      'ledger',basis_id,NEW.landed_cost) THEN
    RAISE EXCEPTION 'Cancellation reversal journal lines must exactly offset the original pair';
  END IF;
  IF NEW.released_credit IS DISTINCT FROM (
      SELECT COALESCE(SUM(-allocation.amount),0)::numeric
      FROM intercompany_payment_allocations allocation
      WHERE allocation.trade_id=NEW.trade_id AND allocation.allocation_kind='cancel_release'
    ) THEN
    RAISE EXCEPTION 'Cancellation credit evidence must match original pair release rows';
  END IF;
  IF EXISTS(SELECT 1 FROM intercompany_destination_receipts WHERE trade_id=NEW.trade_id)
     OR EXISTS(SELECT 1 FROM intercompany_shared_charge_allocations
       WHERE trade_id=NEW.trade_id AND amount<>0) THEN
    RAISE EXCEPTION 'Received stock or unreassigned shared invoice charge prevents cancellation';
  END IF;
  RETURN NEW;
END $fn$;

