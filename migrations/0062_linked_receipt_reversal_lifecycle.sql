-- Allow append-only replacements. Original receipts/items and their journals
-- remain immutable. The only transition to inactive is a verified compensation
-- event with the exact original stock and ledger inverses.
ALTER TABLE public.intercompany_destination_receipts
  DROP CONSTRAINT intercompany_destination_receipts_trade_id_key;
CREATE INDEX ic_destination_receipts_trade_idx
  ON public.intercompany_destination_receipts(trade_id, id);

CREATE FUNCTION public.ic_linked_receipt_is_active(receipt_key bigint)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.intercompany_audit_events a
    WHERE a.event_type='intercompany-linked-receipt-reversed'
      AND a.event_key='ic-linked-receipt-reversed:'||receipt_key
  )
$fn$;

CREATE FUNCTION public.ic_linked_receipt_active_insert_guard()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  PERFORM 1 FROM public.intercompany_trades WHERE id=NEW.trade_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.intercompany_destination_receipts r
    WHERE r.trade_id=NEW.trade_id AND public.ic_linked_receipt_is_active(r.id)
  ) THEN
    RAISE EXCEPTION 'Linked trade already has an active receipt';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_audit_events a ON a.event_key='ic-linked-receipt-reversed:'||r.id
    WHERE r.trade_id=NEW.trade_id AND a.event_type='intercompany-linked-receipt-reversed'
      AND (a.payload->>'postingDate')::date>NEW.posting_date
  ) THEN
    RAISE EXCEPTION 'Replacement receipt cannot predate an earlier compensation';
  END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER ic_linked_receipt_active_insert BEFORE INSERT ON public.intercompany_destination_receipts
FOR EACH ROW EXECUTE FUNCTION public.ic_linked_receipt_active_insert_guard();

-- After an exact receipt compensation, a new versioned PO correction may be
-- made. The physical delete and trade cancellation guards deliberately still
-- reject any historic receipt, even a compensated one.
CREATE OR REPLACE FUNCTION public.ic_phase5_guard_received_revision()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.intercompany_destination_receipts r
    WHERE r.trade_id=NEW.trade_id AND public.ic_linked_receipt_is_active(r.id)
  ) THEN
    RAISE EXCEPTION 'ERP stock already received; PO and charge changes need a reviewed inventory/COGS correction';
  END IF;
  RETURN NEW;
END $fn$;

CREATE FUNCTION public.ic_linked_receipt_inverse_journal_ok(original_key integer, inverse_key integer,
  owner_key integer, receipt_key bigint, day_key date, source_kind text)
RETURNS boolean LANGUAGE plpgsql STABLE AS $fn$
BEGIN
  IF original_key IS NULL THEN RETURN inverse_key IS NULL; END IF;
  IF inverse_key IS NULL OR inverse_key=original_key OR NOT EXISTS (
    SELECT 1 FROM public.vouchers o JOIN public.vouchers v ON v.id=inverse_key
    JOIN public.accounting_posting_requests p ON p.voucher_id=v.id AND p.company_id=v.company_id
    WHERE o.id=original_key AND o.company_id=owner_key AND v.company_id=owner_key
      AND o.source_module='INTERCOMPANY_CONTAINER' AND v.source_module='INTERCOMPANY_CONTAINER'
      AND o.voucher_type='Journal' AND v.voucher_type='Journal' AND v.voucher_date=day_key
      AND o.currency='USD' AND v.currency='USD' AND o.posted_by_engine AND v.posted_by_engine
      AND NOT o.optional AND NOT v.optional AND o.deleted_at IS NULL AND v.deleted_at IS NULL
      AND v.total_amount=o.total_amount AND p.source_type=source_kind
      AND p.source_id=receipt_key::text AND p.idempotency_key=source_kind||':'||receipt_key
  ) THEN RETURN FALSE; END IF;
  -- Compare multisets, not just sums: exact opposing ledger targets and USD
  -- amounts are required, and every original entry must be represented once.
  IF EXISTS (
    (SELECT ledger_account_id, coalesce(credit_amount,0), coalesce(debit_amount,0)
     FROM public.voucher_entries WHERE voucher_id=original_key AND company_id=owner_key
     EXCEPT ALL
     SELECT ledger_account_id, coalesce(debit_amount,0), coalesce(credit_amount,0)
     FROM public.voucher_entries WHERE voucher_id=inverse_key AND company_id=owner_key)
    UNION ALL
    (SELECT ledger_account_id, coalesce(debit_amount,0), coalesce(credit_amount,0)
     FROM public.voucher_entries WHERE voucher_id=inverse_key AND company_id=owner_key
     EXCEPT ALL
     SELECT ledger_account_id, coalesce(credit_amount,0), coalesce(debit_amount,0)
     FROM public.voucher_entries WHERE voucher_id=original_key AND company_id=owner_key)
  ) OR EXISTS (
    SELECT 1 FROM public.voucher_entries e
    WHERE e.voucher_id IN(original_key,inverse_key)
      AND (e.company_id<>owner_key OR e.ledger_account_id IS NULL OR e.bank_account_id IS NOT NULL
        OR e.supplier_id IS NOT NULL OR e.customer_id IS NOT NULL OR e.employee_id IS NOT NULL
        OR e.factory_supplier_id IS NOT NULL OR e.fixed_asset_id IS NOT NULL OR e.transaction_currency IS DISTINCT FROM 'USD'
        OR e.historical_exchange_rate IS DISTINCT FROM 1::numeric
        OR e.base_debit_amount IS DISTINCT FROM coalesce(e.debit_amount,0)
        OR e.base_credit_amount IS DISTINCT FROM coalesce(e.credit_amount,0)
        OR e.transaction_debit_amount IS DISTINCT FROM coalesce(e.debit_amount,0)
        OR e.transaction_credit_amount IS DISTINCT FROM coalesce(e.credit_amount,0))
  ) THEN RETURN FALSE; END IF;
  RETURN EXISTS(SELECT 1 FROM public.voucher_entries WHERE voucher_id=original_key AND company_id=owner_key);
END $fn$;

CREATE FUNCTION public.ic_linked_receipt_reversal_event_guard()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE r public.intercompany_destination_receipts%ROWTYPE;
DECLARE t public.intercompany_trades%ROWTYPE;
DECLARE day_key date;
DECLARE base_inverse integer;
DECLARE local_inverse integer;
DECLARE expected_count integer;
BEGIN
  IF NEW.event_type<>'intercompany-linked-receipt-reversed' AND
      NEW.event_key NOT LIKE 'ic-linked-receipt-reversed:%' THEN RETURN NEW; END IF;
  IF NEW.event_type<>'intercompany-linked-receipt-reversed' THEN
    RAISE EXCEPTION 'Invalid receipt compensation event type';
  END IF;
  SELECT * INTO r FROM public.intercompany_destination_receipts
    WHERE id=(NEW.payload->>'receiptId')::bigint FOR UPDATE;
  SELECT * INTO t FROM public.intercompany_trades WHERE id=r.trade_id FOR UPDATE;
  day_key:=(NEW.payload->>'postingDate')::date;
  base_inverse:=(NEW.payload->>'receiptReversalVoucherId')::integer;
  local_inverse:=(NEW.payload->>'localReversalVoucherId')::integer;
  IF r.id IS NULL OR t.id IS NULL OR t.state<>'active'
    OR t.relationship_id<>r.relationship_id OR t.destination_company_id<>r.destination_company_id
    OR NEW.event_key<>'ic-linked-receipt-reversed:'||r.id OR NEW.source_reference IS DISTINCT FROM r.id::text
    OR NEW.source_company_id<>t.source_company_id OR NEW.relationship_id IS DISTINCT FROM t.relationship_id
    OR NEW.payload->>'tradeId' IS DISTINCT FROM t.id::text
    OR NEW.payload->>'destinationCompanyId' IS DISTINCT FROM r.destination_company_id::text
    OR day_key IS NULL OR day_key<r.posting_date
    OR NOT public.erp_company_scope_matches(t.source_company_id)
    OR NOT public.erp_company_scope_matches(r.destination_company_id)
    OR NOT public.ic_linked_receipt_is_active(r.id)
    OR EXISTS(SELECT 1 FROM public.container_sales s WHERE s.container_id=t.physical_container_id AND s.company_id=r.destination_company_id)
    OR EXISTS(SELECT 1 FROM public.fiscal_period_closures f WHERE f.company_id=r.destination_company_id AND f.status='CLOSED'
      AND f.period_start_date<=day_key AND f.period_end_date>=day_key)
    OR length(btrim(coalesce(NEW.payload->>'reason','')))<3
    OR (r.local_charge_total>0 AND (NEW.payload->>'confirmedLocalChargeCorrection' IS DISTINCT FROM 'true'
      OR length(btrim(coalesce(NEW.payload->>'localChargeEvidence','')))<8))
    OR (NEW.payload->>'requestFingerprint') IS NULL
    OR (NEW.payload->>'requestFingerprint') !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid or stale linked receipt compensation evidence';
  END IF;
  IF NOT public.ic_linked_receipt_inverse_journal_ok(r.receipt_voucher_id,base_inverse,r.destination_company_id,r.id,day_key,'ic-linked-receipt-reversal-base')
    OR NOT public.ic_linked_receipt_inverse_journal_ok(r.local_charge_voucher_id,local_inverse,r.destination_company_id,r.id,day_key,'ic-linked-receipt-reversal-local')
    OR (base_inverse IS NOT NULL AND base_inverse=local_inverse) THEN
    RAISE EXCEPTION 'Linked receipt compensation journals do not exactly reverse original receipt';
  END IF;
  SELECT count(*) INTO expected_count FROM public.intercompany_destination_receipt_items WHERE receipt_id=r.id;
  IF expected_count=0 OR jsonb_typeof(NEW.payload->'movementIds') IS DISTINCT FROM 'array'
    OR jsonb_array_length(NEW.payload->'movementIds')<>expected_count
    OR (SELECT count(*) FROM public.canonical_stock_movements m
      JOIN public.intercompany_destination_receipt_items i ON i.canonical_movement_id=m.reversal_of_movement_id
      WHERE i.receipt_id=r.id AND m.company_id=r.destination_company_id AND m.location_id=r.location_id
        AND m.stock_item_id=i.stock_item_id AND m.movement_kind='reversal'
        AND m.source_type='intercompany-destination-receipt-reversal' AND m.source_id=r.id::text
        AND m.quantity_delta=-i.quantity AND round(abs(m.quantity_delta)*m.unit_cost,2)=i.value_moved
        AND NEW.payload->'movementIds' @> jsonb_build_array(m.id))<>expected_count
    OR EXISTS (SELECT 1 FROM public.intercompany_destination_receipt_items i WHERE i.receipt_id=r.id
      AND (SELECT count(*) FROM public.canonical_stock_movements m WHERE m.reversal_of_movement_id=i.canonical_movement_id)<>1) THEN
    RAISE EXCEPTION 'Linked receipt compensation stock movements do not match the original receipt';
  END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER ic_linked_receipt_reversal_event BEFORE INSERT ON public.intercompany_audit_events
FOR EACH ROW EXECUTE FUNCTION public.ic_linked_receipt_reversal_event_guard();

-- Protect original and new vouchers for both receipt correction and linked sale.
CREATE OR REPLACE FUNCTION public.properties_historical_posted_voucher(vid integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 -- 0061 per-charge local payments plus append-only receipt reversal and
 -- linked container sale vouchers.
 SELECT vid IS NOT NULL AND NOT (
   COALESCE(current_setting('app.linked_local_charge_split', true),'')='on'
   AND (EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid)
     OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=vid))
 ) AND (EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
    AND e.payload#>'{manifest,postedVoucherIds}' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.state='completed' AND vid=ANY(r.posted_voucher_ids) AND public.properties_historical_trade_origin(r.trade_id))
 OR EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid OR d.receipt_voucher_id=vid)
 OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=vid)
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='intercompany-linked-receipt-reversed'
   AND (e.payload->>'receiptReversalVoucherId'=vid::text OR e.payload->>'localReversalVoucherId'=vid::text))
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='intercompany-linked-container-sold'
   AND (e.payload->>'salesVoucherId'=vid::text OR e.payload->>'cogsVoucherId'=vid::text))
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-parent-credit-handover-committed' AND e.payload->'postedVoucherIds' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-freight-account-handover'
   AND (e.payload->'postedVoucherIds' @> jsonb_build_array(vid) OR e.payload->'originalVoucherIds' @> jsonb_build_array(vid))))
$fn$;

CREATE OR REPLACE FUNCTION public.ic_phase5_preserve_closed_trade_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE pid INTEGER; cid INTEGER; vid INTEGER;
BEGIN
  IF TG_TABLE_NAME='purchase_orders' THEN
    pid:=CASE WHEN TG_OP='INSERT' THEN NEW.id ELSE OLD.id END;
  ELSIF TG_TABLE_NAME='po_line_items' THEN
    pid:=CASE WHEN TG_OP='INSERT' THEN NEW.po_id ELSE OLD.po_id END;
  ELSIF TG_TABLE_NAME='container_charges' THEN
    cid:=CASE WHEN TG_OP='INSERT' THEN NEW.container_id ELSE OLD.container_id END;
  ELSIF TG_TABLE_NAME='containers' THEN
    cid:=OLD.id;
  ELSIF TG_TABLE_NAME='voucher_entries' THEN
    vid:=CASE WHEN TG_OP='INSERT' THEN NEW.voucher_id ELSE OLD.voucher_id END;
  ELSE
    vid:=CASE WHEN TG_OP='INSERT' THEN NEW.id ELSE OLD.id END;
  END IF;
  IF pid IS NOT NULL AND EXISTS (
    SELECT 1 FROM intercompany_trades t
    WHERE (t.state='canceled' OR EXISTS(
      SELECT 1 FROM intercompany_destination_receipts r WHERE r.trade_id=t.id AND public.ic_linked_receipt_is_active(r.id)
    )) AND (
      t.destination_po_id=pid OR t.original_supplier_po_id=pid
      OR EXISTS(SELECT 1 FROM intercompany_trade_source_pos sp WHERE sp.trade_id=t.id AND sp.source_po_id=pid)
    )
  ) THEN RAISE EXCEPTION 'Received or canceled intercompany purchase orders and lines are immutable'; END IF;
  IF cid IS NOT NULL AND EXISTS (
    SELECT 1 FROM intercompany_trades t WHERE (t.state='canceled' OR EXISTS(
      SELECT 1 FROM intercompany_destination_receipts r WHERE r.trade_id=t.id AND public.ic_linked_receipt_is_active(r.id)
    )) AND t.physical_container_id=cid
  ) THEN RAISE EXCEPTION 'Received or canceled intercompany physical container and charge evidence cannot be altered'; END IF;
  IF vid IS NOT NULL AND EXISTS (
    SELECT 1 FROM intercompany_trade_cancellations c
    WHERE vid IN (c.source_sale_reversal_voucher_id,c.source_cost_reversal_voucher_id,c.destination_git_reversal_voucher_id)
    UNION ALL
    SELECT 1 FROM intercompany_destination_receipts r WHERE vid=r.receipt_voucher_id
  ) THEN RAISE EXCEPTION 'Phase 5 posted vouchers and their entries are immutable'; END IF;
  -- Updates may not move an unrelated journal entry INTO an existing
  -- protected Phase 5 voucher, even if the old voucher was unprotected.
  IF TG_TABLE_NAME='voucher_entries' THEN
    IF TG_OP='UPDATE' THEN
      IF NEW.voucher_id IS DISTINCT FROM OLD.voucher_id
        AND (
          EXISTS (SELECT 1 FROM intercompany_trade_cancellations c
            WHERE NEW.voucher_id IN (c.source_sale_reversal_voucher_id,
              c.source_cost_reversal_voucher_id,c.destination_git_reversal_voucher_id))
          OR EXISTS (SELECT 1 FROM intercompany_destination_receipts r
            WHERE r.receipt_voucher_id=NEW.voucher_id)
        ) THEN
        RAISE EXCEPTION 'Cannot move a journal entry into a protected Phase 5 voucher';
      END IF;
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;
