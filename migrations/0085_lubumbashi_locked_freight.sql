-- Lubumbashi: a synchronized freight revision changes the current PO projection.
-- Dated OTW comes from the immutable manifest plus completed revisions through
-- the requested day. Neither the original voucher nor the PO lines are unlocked.
CREATE FUNCTION public.erp_management_lubumbashi_freight_guard()
RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE
  cutoff date;
  eligible boolean := false;
  linked_trade integer;
  final_cost numeric;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
    IF OLD.company_id=1 AND OLD.status='Open' AND NEW.charges_edited IS TRUE
       AND NEW.freight>=0 AND OLD.freight IS NOT NULL AND NEW.freight<>OLD.freight
       AND (to_jsonb(OLD)-ARRAY['freight','charges_edited']) =
           (to_jsonb(NEW)-ARRAY['freight','charges_edited']) THEN
      cutoff := public.erp_management_locked_through(OLD.company_id);
      IF cutoff IS NOT NULL AND OLD.voucher_id IS NOT NULL THEN
        SELECT least(v.voucher_date,v.effective_date)<=cutoff INTO eligible
          FROM public.vouchers v WHERE v.id=OLD.voucher_id AND v.company_id=OLD.company_id;
        IF eligible IS NULL THEN
          RAISE EXCEPTION 'Cannot verify original freight voucher date';
        END IF;
      END IF;
    END IF;
  END IF;

  IF eligible THEN
    -- Require the existing authorized, unreceived Properties trade. The ordinary
    -- linked PO guard and all source, payment and voucher guards still run.
    SELECT t.id,bc.confirmed_landed_cost INTO linked_trade,final_cost
      FROM public.intercompany_trades t
      JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
      JOIN public.intercompany_trade_revisions r ON r.trade_id=t.id
      JOIN public.containers c ON c.id=t.physical_container_id AND c.company_id=t.source_company_id
      WHERE t.destination_po_id=OLD.id AND t.destination_company_id=OLD.company_id
        AND t.source_company_id=13 AND t.physical_container_id=OLD.container_id
        AND (public.erp_management_locked_through(t.source_company_id) IS NULL OR
             c.import_date>public.erp_management_locked_through(t.source_company_id))
        AND t.state='active' AND public.properties_historical_trade_origin(t.id)
        AND NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts dr WHERE dr.trade_id=t.id)
        AND r.kind='line_edit' AND r.posting_date>cutoff
        AND r.evidence->>'historicalAdjustment'='true'
        AND NOT (r.evidence ? 'articleCorrections')
        AND r.evidence#>>'{costAdjustment,version}' IN ('2','3')
        AND (r.evidence#>>'{costAdjustment,goodsDelta}')::numeric=0
        AND (r.evidence#>>'{costAdjustment,before,freight}')::numeric=OLD.freight
        AND (r.evidence#>>'{costAdjustment,after,freight}')::numeric=NEW.freight
        AND (r.evidence#>'{costAdjustment,before}')-'freight' =
            (r.evidence#>'{costAdjustment,after}')-'freight'
        AND r.amount_after-r.amount_before=NEW.freight-OLD.freight
        AND CASE WHEN TG_WHEN='BEFORE' THEN
          r.id=nullif(current_setting('erp.ic_edit_revision',true),'')::bigint
          AND r.state='posting' AND public.ic_edit_scope_matches(t.id)
        ELSE
          r.state='completed' AND r.revision_number=t.version AND r.amount_after=bc.confirmed_landed_cost
        END;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Locked freight requires a matching open-period linked revision';
    END IF;
    IF TG_WHEN='AFTER' THEN
      -- Validate the journal pairs, audit evidence, original manifest, revision
      -- history and both PO totals after the linked transaction has finished.
      IF public.properties_historical_cost_chain_ok(linked_trade,NULL::date,final_cost) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Locked freight revision did not reconcile';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_WHEN='AFTER' THEN RETURN NULL; END IF;
  -- Identical ordinary PO date checks to erp_management_document_guard.
  IF TG_OP IN ('UPDATE','DELETE') THEN
    PERFORM public.erp_assert_management_document_row(TG_TABLE_NAME,to_jsonb(OLD));
  END IF;
  IF TG_OP IN ('UPDATE','INSERT') THEN
    PERFORM public.erp_assert_management_document_row(TG_TABLE_NAME,to_jsonb(NEW));
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE TRIGGER purchase_orders_management_period_guard
BEFORE INSERT OR DELETE OR UPDATE ON public.purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.erp_management_lubumbashi_freight_guard();

CREATE CONSTRAINT TRIGGER purchase_orders_management_freight_commit
AFTER UPDATE ON public.purchase_orders DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.erp_management_lubumbashi_freight_guard();
