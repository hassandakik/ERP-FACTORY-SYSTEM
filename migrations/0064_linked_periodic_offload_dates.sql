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
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
