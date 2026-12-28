-- Preserve workbook and historical provenance; additions have their own completed revision.
ALTER TABLE public.intercompany_trade_line_links
  ADD COLUMN added_revision_id bigint REFERENCES public.intercompany_trade_revisions(id) ON DELETE RESTRICT,
  DROP CONSTRAINT ic_trade_line_origin_check,
  ADD CONSTRAINT ic_trade_line_origin_check CHECK (
    num_nonnulls(original_excel_row, original_po_line_id, added_revision_id)=1
  );
CREATE UNIQUE INDEX ic_trade_line_added_revision_unique
  ON public.intercompany_trade_line_links(added_revision_id);

CREATE FUNCTION public.ic_article_addition_row_ok(trade_key integer, po_key integer, stock_key integer,
  item_label text, qty numeric, unit_rate numeric, total numeric)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.intercompany_trade_revisions r
    JOIN public.intercompany_trades t ON t.id=r.trade_id
    JOIN public.containers c ON c.id=t.physical_container_id
    JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
    JOIN public.intercompany_import_batches b ON b.id=bc.batch_id AND b.origin_kind='excel'
    JOIN public.purchase_orders p ON p.id=po_key AND p.status='Open' AND p.container_id=c.id
    JOIN public.stock_items s ON s.id=stock_key AND s.company_id=p.company_id AND s.active AND s.deleted_at IS NULL
    WHERE r.id=NULLIF(current_setting('erp.ic_edit_revision',true),'')::bigint
      AND r.trade_id=trade_key AND r.kind='line_edit' AND r.state='posting'
      AND t.state='active' AND c.status='OTW' AND c.offload_date IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.intercompany_destination_receipts rr
        WHERE rr.trade_id=t.id AND public.ic_linked_receipt_is_active(rr.id))
      AND ((p.id=t.original_supplier_po_id AND p.company_id=t.source_company_id
           AND p.id::text=r.evidence#>>'{articleAddition,sourcePoId}'
           AND s.id::text=r.evidence#>>'{articleAddition,sourceId}')
        OR (p.id=t.destination_po_id AND p.company_id=t.destination_company_id
           AND p.id::text=r.evidence#>>'{articleAddition,destinationPoId}'
           AND s.id::text=r.evidence#>>'{articleAddition,destinationId}'))
      AND item_label=s.name AND item_label=r.evidence#>>'{articleAddition,itemName}'
      AND qty>0 AND qty=(r.evidence#>>'{articleAddition,quantity}')::numeric
      AND unit_rate>0 AND unit_rate=(r.evidence#>>'{articleAddition,rate}')::numeric
      AND total=round(qty*unit_rate,2) AND total=(r.evidence#>>'{articleAddition,lineTotal}')::numeric
      AND length(btrim(r.evidence#>>'{articleAddition,documentReference}'))>=5
      AND public.ic_edit_scope_matches(trade_key)
  )
$fn$;

-- Guard every insertion into an existing linked PO. The narrow exception
-- accepts only the exact row predeclared by the current posting revision.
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
    IF TG_TABLE_NAME='po_line_items' AND TG_OP='INSERT' THEN
      IF NEW.native_rate IS NULL AND NEW.native_line_total IS NULL AND
        public.ic_article_addition_row_ok(protected_trade_id,NEW.po_id,NEW.stock_item_id,
          NEW.item_name,NEW.quantity,NEW.rate,NEW.line_total) THEN
        RETURN NEW;
      END IF;
    END IF;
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

-- Verify provenance, pair, canonical identities and financial revision when the
-- transaction commits. Original Excel rows cannot be substituted for an addition.
CREATE FUNCTION public.ic_assert_added_article_pair()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE target_trade integer; linked record;
BEGIN
  SELECT t.id INTO target_trade FROM public.intercompany_trades t
  WHERE t.state='active'
    AND (t.original_supplier_po_id=NEW.po_id OR t.destination_po_id=NEW.po_id)
  LIMIT 1;
  IF target_trade IS NULL THEN RAISE EXCEPTION 'Added linked article must belong to an active trade'; END IF;
  SELECT * INTO linked FROM public.intercompany_trade_line_links l
    WHERE l.trade_id=target_trade AND NEW.id IN(l.source_line_id,l.destination_line_id);
  IF linked.added_revision_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.intercompany_trade_revisions r
    JOIN public.intercompany_trades t ON t.id=r.trade_id
    JOIN public.intercompany_audit_events a ON a.event_key='ic-trade-revision:'||r.id
      AND a.event_type='linked-intercompany-cost-revision'
      AND a.source_company_id=t.source_company_id AND a.relationship_id=t.relationship_id
    JOIN public.po_line_items s ON s.id=linked.source_line_id AND s.po_id=t.original_supplier_po_id
    JOIN public.po_line_items d ON d.id=linked.destination_line_id AND d.po_id=t.destination_po_id
    JOIN public.stock_items ss ON ss.id=s.stock_item_id AND ss.company_id=t.source_company_id
    JOIN public.stock_items ds ON ds.id=d.stock_item_id AND ds.company_id=t.destination_company_id
    WHERE r.id=linked.added_revision_id AND r.trade_id=target_trade AND r.kind='line_edit'
      AND r.state='completed' AND r.revision_number=t.version
      AND a.payload->'articleAddition'=r.evidence->'articleAddition'
      AND s.stock_item_id::text=r.evidence#>>'{articleAddition,sourceId}'
      AND d.stock_item_id::text=r.evidence#>>'{articleAddition,destinationId}'
      AND ss.code=ds.code AND btrim(ss.code)<>'' AND ss.name=ds.name
      AND lower(btrim(ss.uom))=lower(btrim(ds.uom)) AND btrim(ss.uom)<>''
      AND s.item_name=d.item_name AND s.item_name=r.evidence#>>'{articleAddition,itemName}'
      AND s.quantity=d.quantity AND s.rate=d.rate AND s.line_total=d.line_total
      AND s.quantity=(r.evidence#>>'{articleAddition,quantity}')::numeric
      AND s.rate=(r.evidence#>>'{articleAddition,rate}')::numeric
      AND s.line_total=(r.evidence#>>'{articleAddition,lineTotal}')::numeric
  ) THEN RAISE EXCEPTION 'Added linked article requires a completed paired cost revision'; END IF;
  RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER ic_article_addition_pair_commit AFTER INSERT ON public.po_line_items
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (NULLIF(current_setting('erp.ic_edit_revision',true),'') IS NOT NULL)
EXECUTE FUNCTION public.ic_assert_added_article_pair();
