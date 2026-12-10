-- Only the original Inventory/GIT journal of an untouched, zero-variance v2
-- receipt may be re-dated, within the same open accounting month.
CREATE FUNCTION public.erp_git_receipt_v2_date_only_eligible(cid integer, rid bigint)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT EXISTS (
   SELECT 1 FROM public.intercompany_destination_receipts r
   JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.state='active'
     AND t.relationship_id=r.relationship_id AND t.destination_company_id=r.destination_company_id
   JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id
     AND a.event_type='intercompany-destination-stock-received'
     AND a.relationship_id=r.relationship_id AND a.source_company_id=t.source_company_id
   JOIN public.vouchers v ON v.id=r.receipt_voucher_id AND v.company_id=r.destination_company_id
   WHERE r.id=rid AND r.destination_company_id=cid AND public.erp_company_scope_matches(cid)
     AND r.accounting_basis='git' AND r.local_charge_total=0 AND r.local_charge_voucher_id IS NULL
     AND v.deleted_at IS NULL AND NOT v.optional AND v.posted_by_engine AND v.reversal_of_voucher_id IS NULL
     AND v.voucher_type='Journal' AND v.currency='USD' AND v.source_module='INTERCOMPANY_CONTAINER'
     AND v.total_amount=r.landed_cost AND v.voucher_date=r.posting_date
     AND COALESCE(v.effective_date,v.voucher_date)=r.posting_date
     AND a.payload @> jsonb_build_object('tradeId',t.id,'destinationCompanyId',cid,
       'canonicalContainerId',t.physical_container_id,'locationId',r.location_id,'voucherId',v.id,
       'accountingBasis','git','stockEvidenceVersion','linked-receipt-stock-v2','stockVarianceOverride',true)
     AND a.payload->>'localChargeTotal' IN ('0','0.00')
     AND a.payload->'localChargeVoucherId'='null'::jsonb
     AND a.payload->'localChargeVoucherIds'='[]'::jsonb
     AND a.payload#>>'{stockVarianceSettlement,cogsVariance}'='0.00'
     AND a.payload#>'{stockVarianceSettlement,voucherId}'='null'::jsonb
     AND a.payload#>>'{stockVarianceSettlement,accountingBasis}'='git'
     AND a.payload#>>'{stockVarianceSettlement,grossReceiptValue}'=r.landed_cost::text
     AND a.payload#>>'{stockVarianceSettlement,netInventoryValue}'=r.landed_cost::text
     AND NOT EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
       WHERE c.trade_id=t.id AND c.destination_company_id=cid)
     AND EXISTS (SELECT 1 FROM public.accounting_posting_requests p
       WHERE p.company_id=cid AND p.voucher_id=v.id AND p.source_type='ic-phase5-destination-receipt'
         AND p.source_id IN (t.id::text,t.id::text||':'||r.request_key)
         AND p.idempotency_key=p.source_type||':'||p.source_id)
     AND NOT EXISTS (SELECT 1 FROM public.accounting_posting_requests p
       WHERE p.company_id=cid AND p.source_type='ic-linked-receipt-stock-settlement'
         AND (p.source_id=t.id::text OR p.source_id LIKE t.id::text||':%'))
     AND NOT EXISTS (SELECT 1 FROM public.vouchers rev WHERE rev.company_id=cid
       AND rev.reversal_of_voucher_id=v.id)
     AND NOT EXISTS (SELECT 1 FROM public.intercompany_audit_events h
       WHERE h.event_type IN ('intercompany-linked-receipt-lifecycle','intercompany-linked-receipt-reversed',
                             'intercompany-linked-container-sold')
         AND h.relationship_id=t.relationship_id AND h.source_company_id=t.source_company_id
         AND (h.payload->>'receiptId'=r.id::text OR h.payload->>'tradeId'=t.id::text)
         AND h.id::text IS DISTINCT FROM current_setting('app.linked_receipt_date_event_id',true))
 );
$fn$;

-- Shared authorization probe for both independent receipt-journal guards.
-- It is a predicate only; conventional writes still reach the immutable error.
CREATE FUNCTION public.erp_git_receipt_v2_date_only_transition_allowed(old_row jsonb,new_row jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT (new_row-'voucher_date'-'effective_date'-'updated_by') =
        (old_row-'voucher_date'-'effective_date'-'updated_by')
    AND (new_row->>'voucher_date') IS DISTINCT FROM (old_row->>'voucher_date')
    AND (new_row->>'effective_date')=(new_row->>'voucher_date')
    AND left(new_row->>'voucher_date',7)=left(old_row->>'voucher_date',7)
    AND EXISTS (
      SELECT 1 FROM public.intercompany_audit_events a
      JOIN public.intercompany_destination_receipts r ON r.receipt_voucher_id=(old_row->>'id')::integer
        AND r.relationship_id=a.relationship_id AND r.destination_company_id=(old_row->>'company_id')::integer
      JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.state='active'
        AND t.destination_company_id=(old_row->>'company_id')::integer AND t.relationship_id=r.relationship_id
        AND t.source_company_id=a.source_company_id AND t.physical_container_id::text=a.source_reference
      WHERE a.id::text=current_setting('app.linked_receipt_date_event_id',true)
        AND a.event_type='intercompany-linked-receipt-lifecycle'
        AND a.event_key='ic-linked-receipt-lifecycle:'||r.id||':2'
        AND a.payload @> jsonb_build_object(
          'receiptId',r.id,'tradeId',t.id,'destinationCompanyId',(old_row->>'company_id')::integer,
          'state','active','version',2,'action','correct-date','mode','git-v2-date-only','dateOnly',true)
        AND a.payload->>'originalPostingDate'=r.posting_date::text
        AND a.payload->>'previousPostingDate'=(old_row->>'voucher_date')::date::text
        AND a.payload->>'postingDate'=(new_row->>'voucher_date')::date::text
        AND a.payload->'voucherIds'=jsonb_build_array((old_row->>'id')::integer)
        AND public.erp_git_receipt_v2_date_only_eligible((old_row->>'company_id')::integer,r.id)
    );
$fn$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_posted_voucher()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='UPDATE'
    AND OLD.id::text = ANY(string_to_array(COALESCE(current_setting('app.linked_receipt_hold_voucher_ids', true),''),','))
    AND (EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=OLD.id)
      OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=OLD.id))
    AND (to_jsonb(NEW)-'optional') = (to_jsonb(OLD)-'optional')
    AND NEW.optional IS DISTINCT FROM OLD.optional THEN
   RETURN NEW;
 END IF;
 -- The only mutable fields are the dates of this active periodic receipt's
 -- own charges. The same transaction must already have written its audit event.
 IF TG_OP='UPDATE' AND OLD.deleted_at IS NULL AND OLD.posted_by_engine
    AND (to_jsonb(NEW)-'voucher_date'-'effective_date'-'updated_by') =
        (to_jsonb(OLD)-'voucher_date'-'effective_date'-'updated_by')
    AND NEW.voucher_date IS DISTINCT FROM OLD.voucher_date
    AND NEW.effective_date=NEW.voucher_date
    AND EXISTS (
      SELECT 1 FROM public.intercompany_audit_events a
      JOIN public.intercompany_destination_receipts r ON r.id::text=a.payload->>'receiptId'
        AND r.relationship_id=a.relationship_id AND r.destination_company_id=OLD.company_id
        AND r.accounting_basis='historical-periodic' AND r.receipt_voucher_id IS NULL
      JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.state='active'
        AND t.destination_company_id=OLD.company_id AND t.relationship_id=r.relationship_id
        AND t.physical_container_id::text=a.source_reference AND t.source_company_id=a.source_company_id
      WHERE a.id::text=current_setting('app.linked_receipt_date_event_id',true)
        AND public.erp_company_scope_matches(OLD.company_id)
        AND a.event_type='intercompany-linked-receipt-lifecycle'
        AND a.event_key='ic-linked-receipt-lifecycle:'||r.id||':'||(a.payload->>'version')
        AND a.payload->>'mode'='hold' AND a.payload->>'action'='correct-date'
        AND a.payload->'dateOnly'='true'::jsonb AND a.payload->>'state'='active'
        AND a.payload->>'tradeId'=t.id::text AND a.payload->>'destinationCompanyId'=OLD.company_id::text
        AND a.payload->>'originalPostingDate'=r.posting_date::text
        AND a.payload->>'previousPostingDate'=OLD.voucher_date::date::text
        AND a.payload->>'previousPostingDate'=COALESCE(OLD.effective_date,OLD.voucher_date)::date::text
        AND a.payload->>'postingDate'=NEW.voucher_date::date::text
        AND a.payload->'voucherIds' @> jsonb_build_array(OLD.id)
        AND (r.local_charge_voucher_id=OLD.id OR EXISTS(
          SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
          WHERE c.trade_id=r.trade_id AND c.destination_company_id=OLD.company_id AND c.voucher_id=OLD.id))
    ) THEN
   RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND public.erp_git_receipt_v2_date_only_transition_allowed(to_jsonb(OLD),to_jsonb(NEW)) THEN
   RETURN NEW;
 END IF;
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;

CREATE OR REPLACE FUNCTION public.ic_phase5_preserve_closed_trade_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE pid INTEGER; cid INTEGER; vid INTEGER;
BEGIN
  IF TG_TABLE_NAME='vouchers' AND TG_OP='UPDATE'
    AND public.erp_git_receipt_v2_date_only_transition_allowed(to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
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
