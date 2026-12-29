-- A real partial return is not a repricing or reversal of the historical receipt.
ALTER TABLE public.intercompany_trade_revisions DROP CONSTRAINT ic_trade_revision_kind,
  ADD CONSTRAINT ic_trade_revision_kind CHECK(kind IN ('line_edit','shared_invoice_confirm','shared_invoice_reallocate','partial_return'));
CREATE UNIQUE INDEX ic_one_partial_return_per_trade ON public.intercompany_trade_revisions(trade_id) WHERE kind='partial_return';
CREATE OR REPLACE FUNCTION public.ic_phase5_guard_received_revision()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.kind='partial_return' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.intercompany_trades t
      JOIN public.intercompany_destination_receipts dr ON dr.trade_id=t.id
      JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
      JOIN public.intercompany_import_batches b ON b.id=bc.batch_id
      WHERE t.id=NEW.trade_id AND t.state='active' AND b.origin_kind='excel'
        AND public.ic_linked_receipt_is_active(dr.id) AND dr.id::text=NEW.evidence#>>'{partialReturn,receiptId}'
        AND dr.destination_company_id=NEW.initiating_company_id AND dr.accounting_basis='git'
        AND dr.local_charge_total=0 AND dr.local_charge_voucher_id IS NULL
        AND NEW.state='posting' AND NEW.revision_number=t.version+1 AND NEW.posting_date>=dr.posting_date
        AND NEW.amount_before=bc.confirmed_landed_cost AND NEW.amount_after<NEW.amount_before
        AND NEW.amount_before-NEW.amount_after=(NEW.evidence#>>'{partialReturn,totalCredit}')::numeric
        AND jsonb_typeof(NEW.evidence#>'{partialReturn,rows}')='array'
        AND jsonb_array_length(NEW.evidence#>'{partialReturn,rows}') BETWEEN 1 AND 100
        AND length(btrim(NEW.evidence#>>'{partialReturn,documentReference}'))>=5
    ) THEN RAISE EXCEPTION 'Partial return requires an active exact receiving-company receipt and credit evidence'; END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r
    WHERE r.trade_id=NEW.trade_id AND public.ic_linked_receipt_is_active(r.id)) THEN
    RAISE EXCEPTION 'ERP stock already received; PO and charge changes need a reviewed inventory/COGS correction';
  END IF;
  RETURN NEW;
END $fn$;

CREATE FUNCTION public.ic_guard_partial_return_revision() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF OLD.kind='partial_return' AND (TG_OP='DELETE' OR OLD.state='completed'
    OR (to_jsonb(NEW)-ARRAY['state','completed_at','posted_voucher_ids']) IS DISTINCT FROM
       (to_jsonb(OLD)-ARRAY['state','completed_at','posted_voucher_ids'])) THEN
    RAISE EXCEPTION 'Partial return evidence is immutable';
  END IF;
  IF TG_OP='UPDATE' AND OLD.kind<>'partial_return' AND NEW.kind='partial_return' THEN
    RAISE EXCEPTION 'Cannot convert another revision to a partial return';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER ic_partial_return_immutable BEFORE UPDATE OR DELETE ON public.intercompany_trade_revisions
FOR EACH ROW EXECUTE FUNCTION public.ic_guard_partial_return_revision();

CREATE FUNCTION public.ic_assert_partial_return_commit() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE current_revision record; ev jsonb;
BEGIN
  SELECT r.*, t.source_company_id,t.destination_company_id,t.version,bc.confirmed_landed_cost
    INTO current_revision FROM public.intercompany_trade_revisions r
    JOIN public.intercompany_trades t ON t.id=r.trade_id
    JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id WHERE r.id=NEW.id;
  IF current_revision.state<>'completed' OR current_revision.version<>current_revision.revision_number
    OR current_revision.confirmed_landed_cost<>current_revision.amount_after
    OR cardinality(current_revision.posted_voucher_ids)<>2 THEN
    RAISE EXCEPTION 'Partial return must complete its two-company credit atomically';
  END IF;
  SELECT a.payload->'partialReturn' INTO ev FROM public.intercompany_audit_events a
    WHERE a.event_key='ic-trade-revision:'||NEW.id AND a.event_type='linked-intercompany-cost-revision'
      AND a.source_company_id=current_revision.source_company_id AND a.payload->>'kind'='partial_return';
  IF ev IS NULL OR (ev-'rows'-'inventoryRelief') IS DISTINCT FROM ((NEW.evidence->'partialReturn')-'rows')
    OR jsonb_array_length(ev->'rows')<>jsonb_array_length(NEW.evidence#>'{partialReturn,rows}') THEN
    RAISE EXCEPTION 'Partial return credit lacks its completed audit';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(ev->'rows') e
    WHERE NOT EXISTS (SELECT 1 FROM public.inventory_value_movements v
      WHERE v.company_id=current_revision.destination_company_id AND v.source_type='linked-receipt-partial-return'
        AND v.source_id=NEW.id::text AND v.stock_item_id=(e->>'stockItemId')::int
        AND v.quantity_delta=-(e->>'quantity')::numeric AND v.value_delta=-(e->>'inventoryRelief')::numeric)) THEN
    RAISE EXCEPTION 'Partial return must record exact dated inventory relief';
  END IF;
  IF (SELECT count(*) FROM public.accounting_posting_requests p
    JOIN public.vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
    WHERE p.voucher_id=ANY(current_revision.posted_voucher_ids) AND p.source_id=NEW.id::text
      AND ((p.source_type='ic-partial-return-source' AND p.company_id=current_revision.source_company_id)
        OR (p.source_type='ic-partial-return-destination' AND p.company_id=current_revision.destination_company_id))
      AND v.voucher_type='Journal' AND v.currency='USD' AND NOT v.optional AND v.deleted_at IS NULL)<>2 THEN
    RAISE EXCEPTION 'Partial return must post both exact journal identities';
  END IF;
  RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER ic_partial_return_commit AFTER INSERT ON public.intercompany_trade_revisions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind='partial_return') EXECUTE FUNCTION public.ic_assert_partial_return_commit();
