-- Excel-origin linked PO product replacement. Existing accounting and receipt
-- controls remain in force. No existing rows are changed by this migration.
CREATE FUNCTION public.linked_import_product_revision_ok(trade_key integer, correction jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $product$
  SELECT EXISTS (
    SELECT 1
    FROM public.intercompany_trades t
    JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
    JOIN public.intercompany_import_batches batch ON batch.id=bc.batch_id AND batch.origin_kind='excel'
    JOIN public.intercompany_trade_line_links l ON l.trade_id=t.id AND l.original_excel_row IS NOT NULL
    JOIN public.containers physical ON physical.id=t.physical_container_id
    JOIN public.po_line_items sr ON sr.id=l.source_line_id
    JOIN public.po_line_items dr ON dr.id=l.destination_line_id
    JOIN public.purchase_orders sp ON sp.id=sr.po_id AND sp.company_id=t.source_company_id AND sp.status='Open'
    JOIN public.purchase_orders dp ON dp.id=dr.po_id AND dp.id=t.destination_po_id AND dp.company_id=t.destination_company_id AND dp.status='Open'
    JOIN public.stock_items sb ON sb.id::text=correction->>'sourceBeforeId' AND sb.company_id=sp.company_id
    JOIN public.stock_items db ON db.id::text=correction->>'destBeforeId' AND db.company_id=dp.company_id
    JOIN public.stock_items sa ON sa.id::text=correction->>'sourceAfterId' AND sa.company_id=sp.company_id AND sa.active AND sa.deleted_at IS NULL
    JOIN public.stock_items da ON da.id::text=correction->>'destAfterId' AND da.company_id=dp.company_id AND da.active AND da.deleted_at IS NULL
    WHERE t.id=trade_key AND t.state='active' AND physical.status='OTW' AND physical.offload_date IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts rr WHERE rr.trade_id=t.id)
      AND l.id::text=correction->>'lineLinkId' AND sr.id::text=correction->>'sourceId' AND dr.id::text=correction->>'destId'
      AND sa.id<>sb.id AND da.id<>db.id
      AND sa.code=da.code AND btrim(sa.code)<>'' AND sa.name=da.name AND btrim(sa.name)<>'' AND sa.name=correction->>'newName'
      AND lower(btrim(sa.uom))<>'' AND lower(btrim(sa.uom))=lower(btrim(da.uom))
      AND lower(btrim(sa.uom))=lower(btrim(sb.uom)) AND lower(btrim(sa.uom))=lower(btrim(db.uom))
      AND NOT EXISTS (SELECT 1 FROM public.stock_items item WHERE item.company_id=sp.company_id
        AND item.code=sa.code AND item.active AND item.deleted_at IS NULL AND item.id<>sa.id)
      AND NOT EXISTS (SELECT 1 FROM public.stock_items item WHERE item.company_id=dp.company_id
        AND item.code=da.code AND item.active AND item.deleted_at IS NULL AND item.id<>da.id)
  );
$product$;

CREATE FUNCTION public.linked_import_product_write_ok(
  trade_key integer, line_key integer, old_item integer, new_item integer, old_name text, new_name text
)
RETURNS boolean LANGUAGE sql STABLE AS $product$
  SELECT count(*)=1
  FROM public.intercompany_trade_revisions r
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.evidence->'productReplacements','[]'::jsonb)) c
  WHERE r.id=NULLIF(current_setting('erp.ic_edit_revision',true),'')::bigint
    AND r.trade_id=trade_key AND r.kind='line_edit' AND r.state='posting'
    AND new_name=c->>'newName' AND public.linked_import_product_revision_ok(trade_key,c)
    AND (
      (line_key::text=c->>'sourceId' AND old_item::text=c->>'sourceBeforeId' AND new_item::text=c->>'sourceAfterId' AND old_name=c->>'sourceBeforeName')
      OR
      (line_key::text=c->>'destId' AND old_item::text=c->>'destBeforeId' AND new_item::text=c->>'destAfterId' AND old_name=c->>'destBeforeName')
    );
$product$;

CREATE OR REPLACE FUNCTION intercompany_block_legacy_po_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $blocked$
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
      IF NEW.stock_item_id IS DISTINCT FROM OLD.stock_item_id
        AND NOT public.linked_import_product_write_ok(protected_trade_id,OLD.id,OLD.stock_item_id,NEW.stock_item_id,OLD.item_name,NEW.item_name)
      THEN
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
END $blocked$;


-- At commit the other PO must contain its matching replacement and the
-- revision must have completed and recorded its append-only audit event.
CREATE FUNCTION public.assert_linked_import_product_pair_committed()
RETURNS trigger LANGUAGE plpgsql AS $product$
DECLARE link_row record;
BEGIN
  SELECT l.* INTO link_row FROM public.intercompany_trade_line_links l
    WHERE OLD.id IN (l.source_line_id,l.destination_line_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.intercompany_trade_revisions r
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.version=r.revision_number
    JOIN public.intercompany_audit_events e ON e.event_key='ic-trade-revision:'||r.id::text
      AND e.source_company_id=t.source_company_id AND e.event_type='linked-intercompany-cost-revision'
      AND e.payload->'productReplacements'=r.evidence->'productReplacements'
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.evidence->'productReplacements','[]'::jsonb)) c
    JOIN public.po_line_items sr ON sr.id=link_row.source_line_id
    JOIN public.po_line_items dr ON dr.id=link_row.destination_line_id
    WHERE r.trade_id=link_row.trade_id AND r.kind='line_edit' AND r.state='completed'
       AND c->>'lineLinkId'=link_row.id::text AND public.linked_import_product_revision_ok(r.trade_id,c)
       AND sr.stock_item_id::text=c->>'sourceAfterId' AND dr.stock_item_id::text=c->>'destAfterId'
       AND sr.item_name=c->>'newName' AND dr.item_name=c->>'newName'
       AND sr.quantity=dr.quantity AND sr.rate=dr.rate AND sr.line_total=dr.line_total
       AND (
        (OLD.id=sr.id AND OLD.stock_item_id::text=c->>'sourceBeforeId' AND NEW.stock_item_id=sr.stock_item_id)
        OR
        (OLD.id=dr.id AND OLD.stock_item_id::text=c->>'destBeforeId' AND NEW.stock_item_id=dr.stock_item_id)
       )
  ) THEN
    RAISE EXCEPTION 'Product changes must commit both linked PO lines and a completed revision together';
  END IF;
  RETURN NULL;
END $product$;

CREATE CONSTRAINT TRIGGER linked_import_product_pair_commit
AFTER UPDATE OF stock_item_id ON public.po_line_items
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (OLD.stock_item_id IS DISTINCT FROM NEW.stock_item_id)
EXECUTE FUNCTION public.assert_linked_import_product_pair_committed();
