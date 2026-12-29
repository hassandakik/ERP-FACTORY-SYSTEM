-- The reviewed historical amendment is anchored in the already immutable
-- intercompany audit log. Authorization is exact, transaction-local and
-- one-shot. Existing financial guards retain all prior behavior otherwise.
CREATE FUNCTION public.ic_receipt_amendment_context(event_id text)
RETURNS public.intercompany_audit_events LANGUAGE plpgsql STABLE AS $fn$
DECLARE e public.intercompany_audit_events%ROWTYPE; t record;
BEGIN
 IF event_id IS NULL OR event_id !~ '^[1-9][0-9]*$' THEN RETURN NULL; END IF;
 SELECT * INTO e FROM public.intercompany_audit_events WHERE id=event_id::integer
   AND event_type='intercompany-receipt-historical-amendment';
 IF NOT FOUND OR e.payload->>'transactionId' IS DISTINCT FROM txid_current()::text THEN RETURN NULL; END IF;
 SELECT tr.*, dr.id AS receipt_id, rev.id AS revision_id, rev.amount_after AS amount_after
   INTO t FROM public.intercompany_trades tr
   JOIN public.intercompany_destination_receipts dr ON dr.trade_id=tr.id
     AND dr.id::text=e.payload->>'receiptId' AND public.ic_linked_receipt_is_active(dr.id)
   JOIN public.intercompany_trade_revisions rev ON rev.trade_id=tr.id AND rev.kind='partial_return'
     AND rev.state='completed' AND rev.id::text=e.payload->>'partialRevisionId'
     AND rev.revision_number=tr.version AND rev.evidence#>>'{partialReturn,receiptId}'=dr.id::text
   WHERE tr.id::text=e.payload->>'tradeId' AND tr.state='active'
     AND tr.relationship_id=e.relationship_id AND tr.source_company_id=e.source_company_id
     AND tr.physical_container_id::text=e.source_reference
     AND dr.accounting_basis='git' AND dr.local_charge_total=0 AND dr.local_charge_voucher_id IS NULL;
 IF NOT FOUND OR e.event_key IS DISTINCT FROM 'ic-receipt-amendment:'||t.revision_id
   OR t.version::text IS DISTINCT FROM e.payload->>'tradeVersion'
   OR t.amount_after IS DISTINCT FROM (e.payload->>'amendedTotal')::numeric
   OR NOT public.erp_company_scope_matches(t.source_company_id)
   OR NOT public.erp_company_scope_matches(t.destination_company_id)
   OR public.erp_current_company_id() IS DISTINCT FROM t.destination_company_id
   OR EXISTS(SELECT 1 FROM public.intercompany_payment_allocations a WHERE a.trade_id=t.id)
   OR e.actor_user_id IS NULL THEN RETURN NULL; END IF;
 RETURN e;
END $fn$;

CREATE FUNCTION public.ic_receipt_amendment_transition_allowed(table_name text, old_row jsonb, new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $fn$
DECLARE e public.intercompany_audit_events%ROWTYPE; tr jsonb; leg jsonb; vid integer;
DECLARE old_amount numeric; new_amount numeric; is_original boolean; row_company integer;
BEGIN
 e:=public.ic_receipt_amendment_context(current_setting('app.ic_receipt_amendment_event_id',true));
 IF e.id IS NULL OR table_name NOT IN ('vouchers','voucher_entries') THEN RETURN false; END IF;
 vid:=CASE WHEN table_name='vouchers' THEN (old_row->>'id')::integer ELSE (old_row->>'voucher_id')::integer END;
 row_company:=(old_row->>'company_id')::integer;
 SELECT x INTO tr FROM jsonb_array_elements(e.payload->'ledgerTransitions') x WHERE (x#>>'{before,id}')::integer=vid;
 IF NOT FOUND OR (tr#>>'{before,companyId}')::integer IS DISTINCT FROM row_company
   OR new_row->>'company_id' IS DISTINCT FROM old_row->>'company_id' THEN RETURN false; END IF;
 is_original:=tr#>>'{after,deletedAt}' IS NULL;
 IF is_original THEN
   IF NOT EXISTS(
     SELECT 1 FROM public.intercompany_trades t
     JOIN public.intercompany_destination_receipts r ON r.trade_id=t.id AND r.id::text=e.payload->>'receiptId'
     JOIN public.purchase_orders s ON s.id=t.original_supplier_po_id
     JOIN public.purchase_orders d ON d.id=t.destination_po_id
     WHERE t.id::text=e.payload->>'tradeId' AND vid IN(s.voucher_id,d.voucher_id,r.receipt_voucher_id)
   ) THEN RETURN false; END IF;
 ELSE
   IF table_name<>'vouchers' OR NOT EXISTS(
     SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.trade_id::text=e.payload->>'tradeId'
     AND r.state='completed' AND vid=ANY(r.posted_voucher_ids)
     AND r.kind IN ('line_edit','partial_return')
   ) THEN RETURN false; END IF;
 END IF;
 IF table_name='vouchers' THEN
   IF old_row->>'deleted_at' IS NOT NULL OR old_row->>'optional'<>'false'
     OR old_row->>'currency'<>'USD' OR old_row->>'reversal_of_voucher_id' IS NOT NULL
     OR old_row->>'voucher_number' IS DISTINCT FROM tr#>>'{before,voucherNumber}'
     OR old_row->>'voucher_date' IS DISTINCT FROM tr#>>'{before,voucherDate}'
     OR (old_row->>'total_amount')::numeric IS DISTINCT FROM (tr#>>'{before,totalAmount}')::numeric THEN RETURN false; END IF;
   IF is_original THEN
     RETURN (new_row-ARRAY['total_amount','updated_by'])=(old_row-ARRAY['total_amount','updated_by'])
       AND (new_row->>'total_amount')::numeric=(e.payload->>'amendedTotal')::numeric
       AND new_row->>'updated_by'=e.actor_user_id;
   END IF;
   RETURN (new_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number'])=
      (old_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number'])
      AND new_row->>'deleted_at' IS NOT NULL AND new_row->>'deleted_by'=e.actor_user_id
      AND new_row->>'original_voucher_number'=COALESCE(old_row->>'original_voucher_number',old_row->>'voucher_number')
      AND new_row->>'voucher_number'=left(old_row->>'voucher_number',100-length('~DEL'||vid))||'~DEL'||vid
      AND new_row->>'voucher_number'=tr#>>'{after,voucherNumber}';
 END IF;
 SELECT x INTO leg FROM jsonb_array_elements(tr->'entries') x WHERE (x#>>'{before,id}')::integer=(old_row->>'id')::integer;
 IF NOT is_original OR NOT FOUND OR old_row->>'transaction_currency'<>'USD' OR old_row->>'rate_convention'<>'IDENTITY'
   OR (old_row->>'historical_exchange_rate')::numeric<>1
   OR (old_row->>'debit_amount')::numeric IS DISTINCT FROM (leg#>>'{before,debitAmount}')::numeric
   OR (old_row->>'credit_amount')::numeric IS DISTINCT FROM (leg#>>'{before,creditAmount}')::numeric
   OR new_row->>'voucher_id' IS DISTINCT FROM old_row->>'voucher_id'
   OR old_row->>'bank_account_id' IS NOT NULL OR old_row->>'customer_id' IS NOT NULL
   OR old_row->>'employee_id' IS NOT NULL OR old_row->>'fixed_asset_id' IS NOT NULL OR old_row->>'factory_supplier_id' IS NOT NULL
   OR (old_row->>'ledger_account_id' IS NULL)=(old_row->>'supplier_id' IS NULL)
 THEN RETURN false; END IF;
 old_amount:=greatest((old_row->>'debit_amount')::numeric,(old_row->>'credit_amount')::numeric);
 new_amount:=(e.payload->>'amendedTotal')::numeric;
 RETURN old_amount>0 AND new_amount>0
   AND (new_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])=
       (old_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])
   AND (new_row->>'debit_amount')::numeric=CASE WHEN (old_row->>'debit_amount')::numeric>0 THEN new_amount ELSE 0 END
   AND (new_row->>'credit_amount')::numeric=CASE WHEN (old_row->>'credit_amount')::numeric>0 THEN new_amount ELSE 0 END
   AND (new_row->>'transaction_debit_amount')::numeric=(new_row->>'debit_amount')::numeric
   AND (new_row->>'transaction_credit_amount')::numeric=(new_row->>'credit_amount')::numeric
   AND (new_row->>'base_debit_amount')::numeric=(new_row->>'debit_amount')::numeric
   AND (new_row->>'base_credit_amount')::numeric=(new_row->>'credit_amount')::numeric;
END $fn$;

CREATE OR REPLACE FUNCTION public.intercompany_block_legacy_voucher_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM intercompany_trades t
    LEFT JOIN purchase_orders src ON src.id = t.original_supplier_po_id
    LEFT JOIN purchase_orders dst ON dst.id = t.destination_po_id
    WHERE t.state = 'active'
      AND (src.voucher_id = OLD.id OR dst.voucher_id = OLD.id)
  ) OR EXISTS (
    SELECT 1 FROM intercompany_trade_source_pos link
    JOIN intercompany_trades t ON t.id = link.trade_id
    JOIN purchase_orders po ON po.id = link.source_po_id
    WHERE t.state = 'active' AND po.voucher_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM intercompany_audit_events audit
    JOIN intercompany_trades t ON t.id::text = split_part(audit.event_key, ':', 3)
    WHERE t.state = 'active' AND audit.event_type = 'container-import-confirmed'
      AND ((audit.payload->>'sourceSaleVoucherId')::integer = OLD.id OR
           (audit.payload->>'sourceCostVoucherId')::integer = OLD.id)
  ) THEN
    RAISE EXCEPTION 'Linked intercompany vouchers require a coordinated reversal or update';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $function$;

CREATE OR REPLACE FUNCTION public.intercompany_block_legacy_voucher_entry_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE posted_voucher_id INTEGER;
BEGIN
  IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    posted_voucher_id := NEW.voucher_id;
  ELSE
    posted_voucher_id := OLD.voucher_id;
  END IF;
  IF EXISTS (
    SELECT 1 FROM intercompany_trades t
    LEFT JOIN purchase_orders src ON src.id = t.original_supplier_po_id
    LEFT JOIN purchase_orders dst ON dst.id = t.destination_po_id
    WHERE t.state = 'active'
      AND (src.voucher_id = posted_voucher_id OR dst.voucher_id = posted_voucher_id)
  ) OR EXISTS (
    SELECT 1 FROM intercompany_trade_source_pos link
    JOIN intercompany_trades t ON t.id = link.trade_id
    JOIN purchase_orders po ON po.id = link.source_po_id
    WHERE t.state = 'active' AND po.voucher_id = posted_voucher_id
  ) OR EXISTS (
    SELECT 1 FROM intercompany_audit_events audit
    JOIN intercompany_trades t ON t.id::text = split_part(audit.event_key, ':', 3)
    WHERE t.state = 'active'
      AND audit.event_type = 'container-import-confirmed'
      AND (
        (audit.payload->>'sourceSaleVoucherId')::integer = posted_voucher_id OR
        (audit.payload->>'sourceCostVoucherId')::integer = posted_voucher_id
      )
  ) THEN
    RAISE EXCEPTION 'Linked intercompany voucher entries require coordinated changes';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.voucher_id <> OLD.voucher_id THEN
    -- Relinking an unrelated entry INTO a protected voucher must not bypass guard.
    IF EXISTS (
      SELECT 1 FROM intercompany_trades t
      LEFT JOIN purchase_orders src ON src.id = t.original_supplier_po_id
      LEFT JOIN purchase_orders dst ON dst.id = t.destination_po_id
      WHERE t.state = 'active'
        AND (src.voucher_id = NEW.voucher_id OR dst.voucher_id = NEW.voucher_id)
    ) OR EXISTS (
      SELECT 1 FROM intercompany_trade_source_pos link
      JOIN intercompany_trades t ON t.id = link.trade_id
      JOIN purchase_orders po ON po.id = link.source_po_id
      WHERE t.state = 'active' AND po.voucher_id = NEW.voucher_id
    ) OR EXISTS (
      SELECT 1 FROM intercompany_audit_events audit
      JOIN intercompany_trades t ON t.id::text = split_part(audit.event_key, ':', 3)
      WHERE t.state = 'active' AND audit.event_type = 'container-import-confirmed'
        AND (
          (audit.payload->>'sourceSaleVoucherId')::integer = NEW.voucher_id OR
          (audit.payload->>'sourceCostVoucherId')::integer = NEW.voucher_id
        )
    ) THEN
      RAISE EXCEPTION 'Cannot move voucher lines into a protected intercompany voucher';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $function$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_posted_voucher()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND pg_trigger_depth()=2
     AND OLD.id::text=current_setting('app.transport_payment',true)
     AND (to_jsonb(OLD)-string_to_array('total_amount',','))=(to_jsonb(NEW)-string_to_array('total_amount',','))
     AND EXISTS (SELECT FROM public.intercompany_audit_events revision
       WHERE revision.event_key='ic-transport-edit:'||txid_current()::text
       AND revision.event_type='linked-transport-edit'
       AND revision.payload->>'voucherId'=current_setting('app.transport_payment',true)
       AND revision.payload->>'receiptId'=current_setting('app.transport_receipt',true)
       AND revision.payload->>'destinationCompanyId'=current_setting('app.current_company_id',true))
  THEN RETURN NEW; END IF;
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
          WHERE c.trade_id=r.trade_id AND c.destination_company_id=OLD.company_id AND c.voucher_id=OLD.id
            AND c.receipt_generation=(SELECT first_charge.receipt_generation FROM public.intercompany_receipt_local_charge_vouchers first_charge WHERE first_charge.voucher_id=r.local_charge_voucher_id)))
    ) THEN
   RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND public.erp_git_receipt_v2_date_only_transition_allowed(to_jsonb(OLD),to_jsonb(NEW)) THEN
   RETURN NEW;
 END IF;
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_posted_entry()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND pg_trigger_depth()=2
     AND OLD.voucher_id::text=current_setting('app.transport_payment',true)
     AND (to_jsonb(OLD)-string_to_array('debit_amount,credit_amount,base_debit_amount,base_credit_amount,transaction_debit_amount,transaction_credit_amount',','))=(to_jsonb(NEW)-string_to_array('debit_amount,credit_amount,base_debit_amount,base_credit_amount,transaction_debit_amount,transaction_credit_amount',','))
     AND EXISTS (SELECT FROM public.intercompany_audit_events revision
       WHERE revision.event_key='ic-transport-edit:'||txid_current()::text
       AND revision.event_type='linked-transport-edit'
       AND revision.payload->>'voucherId'=current_setting('app.transport_payment',true)
       AND revision.payload->>'receiptId'=current_setting('app.transport_receipt',true)
       AND revision.payload->>'destinationCompanyId'=current_setting('app.current_company_id',true))
  THEN RETURN NEW; END IF;
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.voucher_id) THEN RAISE EXCEPTION 'Historical conversion/adjustment entries are immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.voucher_id) THEN RAISE EXCEPTION 'Cannot append to historical conversion/adjustment voucher'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;

CREATE OR REPLACE FUNCTION public.ic_phase5_preserve_closed_trade_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE pid INTEGER; cid INTEGER; vid INTEGER;
BEGIN
  IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW)) THEN
    RETURN NEW;
  END IF;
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

-- A historical amendment cannot be committed as a ledger-only correction.
-- Every exact source, movement, sale cost and retained inventory balance is
-- verified before commit, while all original records remain auditable.
CREATE FUNCTION public.ic_assert_receipt_amendment_commit()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE e public.intercompany_audit_events%ROWTYPE; t record; v record; trans jsonb; leg jsonb;
DECLARE article jsonb; proposal jsonb; replay jsonb; change jsonb; movement jsonb;
DECLARE expected_ids integer[]; actual_ids integer[]; old_ids integer[]; inverse_ids integer[];
DECLARE dest integer; original_id integer; item integer; location integer; n integer;
DECLARE qty numeric; val numeric; rate numeric;
BEGIN
 e:=public.ic_receipt_amendment_context(NEW.id::text);
 IF e.id IS NULL OR (e.payload->>'reviewFingerprint' ~ '^[a-f0-9]{64}$') IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Historical amendment has no current exact authorization';
 END IF;
 SELECT tr.*,r.location_id,r.receipt_voucher_id,s.voucher_id AS source_voucher_id,d.voucher_id AS dest_voucher_id
 INTO t FROM public.intercompany_trades tr
 JOIN public.intercompany_destination_receipts r ON r.trade_id=tr.id AND r.id::text=e.payload->>'receiptId'
 JOIN public.purchase_orders s ON s.id=tr.original_supplier_po_id
 JOIN public.purchase_orders d ON d.id=tr.destination_po_id
 WHERE tr.id::text=e.payload->>'tradeId';
 dest:=t.destination_company_id; location:=t.location_id;
 IF NOT FOUND OR NOT (
   EXISTS(SELECT 1 FROM public.user_company_roles u WHERE u.user_id=e.actor_user_id AND u.role IN ('Owner','Developer') AND u.company_id=t.source_company_id)
   AND EXISTS(SELECT 1 FROM public.user_company_roles u WHERE u.user_id=e.actor_user_id AND u.role IN ('Owner','Developer') AND u.company_id=dest)
 ) THEN RAISE EXCEPTION 'Historical amendment requires pair owner or receiving Developer'; END IF;
 SELECT array_agg(id ORDER BY id) INTO expected_ids FROM (
   SELECT unnest(ARRAY[t.source_voucher_id,t.dest_voucher_id,t.receipt_voucher_id]) AS id
   UNION ALL SELECT unnest(r.posted_voucher_ids) FROM public.intercompany_trade_revisions r
     WHERE r.trade_id=t.id AND r.state='completed' AND r.kind IN ('line_edit','partial_return')
 ) q;
 SELECT array_agg((x#>>'{before,id}')::integer ORDER BY (x#>>'{before,id}')::integer) INTO actual_ids
 FROM jsonb_array_elements(e.payload->'ledgerTransitions') x;
 IF expected_ids IS DISTINCT FROM actual_ids THEN RAISE EXCEPTION 'Historical amendment voucher membership changed'; END IF;
 FOR trans IN SELECT x FROM jsonb_array_elements(e.payload->'ledgerTransitions') x LOOP
   SELECT * INTO v FROM public.vouchers WHERE id=(trans#>>'{before,id}')::integer;
   IF NOT FOUND OR v.company_id<>(trans#>>'{before,companyId}')::integer
     OR v.voucher_date::text IS DISTINCT FROM trans#>>'{before,voucherDate}'
     OR v.total_amount IS DISTINCT FROM (trans#>>'{after,totalAmount}')::numeric
     OR v.voucher_number IS DISTINCT FROM trans#>>'{after,voucherNumber}'
     OR (v.deleted_at IS NULL) IS DISTINCT FROM (trans#>>'{after,deletedAt}' IS NULL)
   THEN RAISE EXCEPTION 'Historical amendment voucher result changed'; END IF;
   IF v.id IN(t.source_voucher_id,t.dest_voucher_id,t.receipt_voucher_id) AND (
     v.deleted_at IS NOT NULL OR v.total_amount<>(e.payload->>'amendedTotal')::numeric
     OR v.voucher_number<>trans#>>'{before,voucherNumber}'
   ) THEN RAISE EXCEPTION 'Original historical voucher not retained'; END IF;
   IF v.id NOT IN(t.source_voucher_id,t.dest_voucher_id,t.receipt_voucher_id) AND v.deleted_at IS NULL THEN
     RAISE EXCEPTION 'Superseded historical journal still active';
   END IF;
   SELECT count(*) INTO n FROM public.voucher_entries a WHERE a.voucher_id=v.id;
   IF n IS DISTINCT FROM jsonb_array_length(trans->'entries') OR NOT EXISTS(
     SELECT 1 FROM public.voucher_entries a WHERE a.voucher_id=v.id
       HAVING sum(a.debit_amount)=sum(a.credit_amount) AND sum(a.debit_amount)>0
       AND sum(a.debit_amount)=v.total_amount
   ) THEN RAISE EXCEPTION 'Historical amendment journal not balanced'; END IF;
   FOR leg IN SELECT x FROM jsonb_array_elements(trans->'entries') x LOOP
     IF NOT EXISTS(SELECT 1 FROM public.voucher_entries a WHERE a.id=(leg#>>'{before,id}')::integer
       AND a.voucher_id=v.id AND a.company_id=v.company_id
       AND a.debit_amount=(leg#>>'{after,debitAmount}')::numeric
       AND a.credit_amount=(leg#>>'{after,creditAmount}')::numeric
       AND a.base_debit_amount=(leg#>>'{after,baseDebitAmount}')::numeric
       AND a.base_credit_amount=(leg#>>'{after,baseCreditAmount}')::numeric
       AND a.transaction_debit_amount=(leg#>>'{after,transactionDebitAmount}')::numeric
       AND a.transaction_credit_amount=(leg#>>'{after,transactionCreditAmount}')::numeric
       AND a.supplier_id IS NOT DISTINCT FROM (leg#>>'{before,supplierId}')::integer
       AND a.ledger_account_id IS NOT DISTINCT FROM (leg#>>'{before,ledgerAccountId}')::integer
       AND a.transaction_currency='USD' AND a.historical_exchange_rate=1 AND a.rate_convention='IDENTITY'
     ) THEN RAISE EXCEPTION 'Historical amendment entry result changed'; END IF;
   END LOOP;
 END LOOP;
 SELECT count(*) INTO n FROM public.intercompany_destination_receipt_items i WHERE i.receipt_id=(e.payload->>'receiptId')::integer;
 IF n IS DISTINCT FROM jsonb_array_length(e.payload#>'{diagnostic,stock}')
    OR n IS DISTINCT FROM jsonb_array_length(e.payload#>'{stockResult,proof,proposals}')
    OR n IS DISTINCT FROM jsonb_array_length(e.payload#>'{stockResult,results}') THEN
    RAISE EXCEPTION 'Historical amendment requires every original receipt article';
 END IF;
 FOR article IN SELECT x FROM jsonb_array_elements(e.payload#>'{diagnostic,stock}') x LOOP
   item:=(article#>>'{item,stockItemId}')::integer;
   original_id:=(article#>>'{item,canonicalMovementId}')::integer;
   IF NOT EXISTS(SELECT 1 FROM public.intercompany_destination_receipt_items i
     WHERE i.receipt_id=(e.payload->>'receiptId')::integer AND i.stock_item_id=item AND i.canonical_movement_id=original_id)
   THEN RAISE EXCEPTION 'Historical amendment receipt article changed'; END IF;
   SELECT x INTO proposal FROM jsonb_array_elements(e.payload#>'{stockResult,proof,proposals}') x
      WHERE (x->>'stockItemId')::integer=item;
   SELECT x INTO replay FROM jsonb_array_elements(e.payload#>'{stockResult,results}') x WHERE (x->>'stockItemId')::integer=item;
   SELECT i.quantity,i.total_value,i.average_rate INTO qty,val,rate FROM public.inventory i
     WHERE i.company_id=dest AND i.location_id=location AND i.stock_item_id=item;
   IF NOT FOUND OR qty IS DISTINCT FROM (proposal->>'quantity')::numeric
      OR val IS DISTINCT FROM (proposal->>'newInventory')::numeric
      OR rate IS DISTINCT FROM (proposal->>'newRate')::numeric
      OR replay IS NULL THEN RAISE EXCEPTION 'Historical amendment stock does not reconcile'; END IF;
   SELECT array_agg((x.value->>'id')::integer ORDER BY (x.value->>'id')::integer) INTO old_ids
     FROM jsonb_array_elements(article->'movements') WITH ORDINALITY x(value,position) WHERE
     x.position >= (SELECT m.position FROM jsonb_array_elements(article->'movements') WITH ORDINALITY m(value,position)
       WHERE (m.value->>'id')::integer=original_id);
   SELECT array_agg(m.reversal_of_movement_id ORDER BY m.reversal_of_movement_id) INTO inverse_ids
     FROM public.canonical_stock_movements m WHERE m.company_id=dest AND m.location_id=location AND m.stock_item_id=item
       AND m.source_type='ic-receipt-amendment-inverse' AND m.source_id=e.payload->>'partialRevisionId'
       AND m.id IN(SELECT (x#>>'{}')::integer FROM jsonb_array_elements(replay->'inverses') x);
   IF old_ids IS DISTINCT FROM inverse_ids THEN RAISE EXCEPTION 'Historical amendment does not exactly inverse source movement history'; END IF;
   SELECT x INTO movement FROM jsonb_array_elements(e.payload#>'{diagnostic,plan,amended}') x WHERE (x->>'stockItemId')::integer=item;
   IF movement IS NULL THEN
     IF replay->>'receipt' IS NOT NULL THEN RAISE EXCEPTION 'Removed article was received again'; END IF;
   ELSIF NOT EXISTS(SELECT 1 FROM public.canonical_stock_movements m WHERE m.id=(replay->>'receipt')::integer
     AND m.company_id=dest AND m.location_id=location AND m.stock_item_id=item
     AND m.source_type='ic-receipt-amendment-receipt' AND m.source_id=e.payload->>'partialRevisionId'
     AND m.quantity_delta=(movement->>'quantity')::numeric
     AND round(m.quantity_delta*m.unit_cost,2)=(movement->>'value')::numeric
   ) THEN RAISE EXCEPTION 'Historical amendment revised receipt movement missing'; END IF;
   FOR change IN SELECT x FROM jsonb_array_elements(proposal->'changes') x LOOP
     IF NOT EXISTS(SELECT 1 FROM public.sales_items s JOIN public.vouchers h ON h.id=s.voucher_id
       WHERE s.id=(change->>'saleLineId')::integer AND s.stock_item_id=item
         AND h.company_id=dest AND h.location_id=location AND h.deleted_at IS NULL AND NOT h.optional
         AND s.total_sales=(change->>'revenue')::numeric AND s.total_cost=(change->>'newCost')::numeric
         AND s.value_moved=s.total_cost AND s.profit=(change->>'newProfit')::numeric
     ) THEN RAISE EXCEPTION 'Historical amendment sale cost does not reconcile'; END IF;
   END LOOP;
 END LOOP;
 RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER ic_receipt_amendment_commit AFTER INSERT ON public.intercompany_audit_events
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.event_type='intercompany-receipt-historical-amendment')
 EXECUTE FUNCTION public.ic_assert_receipt_amendment_commit();

-- Protect both original and superseded journals from every subsequent
-- ordinary edit, including deleted-items restoration and re-parented entries.
CREATE INDEX ic_receipt_amendment_voucher_audit_idx ON public.intercompany_audit_events
 USING gin ((payload->'ledgerTransitions') jsonb_path_ops)
 WHERE event_type='intercompany-receipt-historical-amendment';
CREATE FUNCTION public.ic_guard_amended_voucher_history()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE old_vid integer; new_vid integer;
BEGIN
 IF TG_TABLE_NAME='vouchers' THEN
   old_vid:=OLD.id;
 ELSE
   IF TG_OP<>'INSERT' THEN old_vid:=OLD.voucher_id; END IF;
   IF TG_OP<>'DELETE' THEN new_vid:=NEW.voucher_id; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.intercompany_audit_events e
   WHERE e.event_type='intercompany-receipt-historical-amendment'
   AND (e.payload->'ledgerTransitions' @> jsonb_build_array(jsonb_build_object('before',jsonb_build_object('id',old_vid)))
        OR e.payload->'ledgerTransitions' @> jsonb_build_array(jsonb_build_object('before',jsonb_build_object('id',new_vid))))
 ) THEN
   IF TG_OP='UPDATE' AND public.ic_receipt_amendment_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW))
   THEN RETURN NEW; END IF;
   RAISE EXCEPTION 'Amended historical journal and its entries are immutable';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER ic_amended_voucher_history_guard BEFORE UPDATE OR DELETE ON public.vouchers
 FOR EACH ROW EXECUTE FUNCTION public.ic_guard_amended_voucher_history();
CREATE TRIGGER ic_amended_entry_history_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
 FOR EACH ROW EXECUTE FUNCTION public.ic_guard_amended_voucher_history();

-- Current receipt projection only. Original receipt rows and movement IDs
-- remain unchanged for audit and evidence readers. security_invoker preserves
-- the caller's existing table RLS.
CREATE VIEW public.ic_receipt_amendment_effective WITH (security_invoker=true) AS
SELECT e.id AS event_id,t.id AS trade_id,r.id AS receipt_id,rev.id AS partial_revision_id,
       t.source_company_id,t.destination_company_id,r.location_id,r.posting_date,e.payload
FROM public.intercompany_audit_events e
JOIN public.intercompany_trades t ON t.id::text=e.payload->>'tradeId'
 AND t.source_company_id=e.source_company_id AND t.relationship_id=e.relationship_id
 AND t.physical_container_id::text=e.source_reference AND t.state='active'
JOIN public.intercompany_destination_receipts r ON r.trade_id=t.id AND r.id::text=e.payload->>'receiptId'
 AND r.destination_company_id=t.destination_company_id AND public.ic_linked_receipt_is_active(r.id)
JOIN public.intercompany_trade_revisions rev ON rev.trade_id=t.id AND rev.id::text=e.payload->>'partialRevisionId'
 AND rev.kind='partial_return' AND rev.state='completed'
 AND rev.evidence#>>'{partialReturn,receiptId}'=r.id::text AND rev.revision_number=t.version
 AND e.event_key='ic-receipt-amendment:'||rev.id::text
WHERE e.event_type='intercompany-receipt-historical-amendment';

CREATE VIEW public.ic_effective_receipt_items WITH (security_invoker=true) AS
SELECT i.id,i.receipt_id,i.stock_item_id,
 CASE WHEN a.event_id IS NULL THEN i.quantity ELSE (amended.row->>'quantity')::numeric END AS quantity,
 CASE WHEN a.event_id IS NULL THEN i.landed_value ELSE (amended.row->>'value')::numeric END AS landed_value,
 CASE WHEN a.event_id IS NULL THEN i.value_moved ELSE (amended.row->>'value')::numeric END AS value_moved,
 CASE WHEN a.event_id IS NULL THEN i.canonical_movement_id ELSE (replay.row->>'receipt')::bigint END AS canonical_movement_id
FROM public.intercompany_destination_receipt_items i
LEFT JOIN public.ic_receipt_amendment_effective a ON a.receipt_id=i.receipt_id
LEFT JOIN LATERAL (
 SELECT x AS row FROM jsonb_array_elements(a.payload#>'{diagnostic,plan,amended}') x
 WHERE (x->>'stockItemId')::integer=i.stock_item_id
) amended ON true
LEFT JOIN LATERAL (
 SELECT x AS row FROM jsonb_array_elements(a.payload#>'{stockResult,results}') x
 WHERE (x->>'stockItemId')::integer=i.stock_item_id
) replay ON true
WHERE a.event_id IS NULL OR amended.row IS NOT NULL;

-- Audited effective purchase projection. Raw purchase documents remain immutable evidence.
CREATE VIEW public.ic_effective_purchase_orders WITH (security_invoker=true) AS
SELECT po.charges_edited,po.company_id,po.container_id,po.created_at,po.currency,po.discount,
 CASE WHEN a.event_id IS NULL THEN po.document_charges ELSE (a.payload#>>'{diagnostic,partial,documentCharges}')::numeric(20,2) END AS document_charges,
 po.freight,po.freight_own_account_id,po.freight_paid_by,po.freight_parent_account_id,po.fumigation,
 po.historical_exchange_rate,po.historical_rate_date,po.id,
 CASE WHEN a.event_id IS NULL THEN po.items_total ELSE (po.items_total-(a.payload#>>'{diagnostic,partial,goodsCredit}')::numeric)::numeric(20,2) END AS items_total,
 po.native_discount,
 CASE WHEN a.event_id IS NULL OR po.native_document_charges IS NULL THEN po.native_document_charges ELSE (a.payload#>>'{diagnostic,partial,documentCharges}')::numeric(20,2) END AS native_document_charges,
 po.native_freight,po.native_fumigation,
 CASE WHEN a.event_id IS NULL OR po.native_items_total IS NULL THEN po.native_items_total ELSE (po.native_items_total-(a.payload#>>'{diagnostic,partial,goodsCredit}')::numeric)::numeric(20,2) END AS native_items_total,
 po.native_line_count,po.native_other_charges,po.native_surcharge,po.other_charges,po.po_number,po.status,po.supplier_id,po.surcharge,po.voucher_id
FROM public.purchase_orders po
LEFT JOIN public.ic_receipt_amendment_effective a ON
 (a.source_company_id=po.company_id AND a.payload#>'{diagnostic,originalSourcePoIds}' @> jsonb_build_array(po.id))
 OR (a.destination_company_id=po.company_id AND a.payload#>>'{diagnostic,originalDestinationPoId}'=po.id::text);

CREATE VIEW public.ic_effective_po_line_items WITH (security_invoker=true) AS
SELECT l.created_at,l.id,l.item_name,
 (l.line_total-COALESCE((returned.row->>'goodsCredit')::numeric,0))::numeric(20,2) AS line_total,
 (l.native_line_total-COALESCE((returned.row->>'goodsCredit')::numeric,0))::numeric(20,2) AS native_line_total,
 l.native_rate,l.po_id,(l.quantity-COALESCE((returned.row->>'quantity')::numeric,0))::numeric(15,3) AS quantity,l.rate,l.stock_item_id
FROM public.po_line_items l JOIN public.purchase_orders po ON po.id=l.po_id
LEFT JOIN public.ic_receipt_amendment_effective a ON
 (a.source_company_id=po.company_id AND a.payload#>'{diagnostic,originalSourcePoIds}' @> jsonb_build_array(po.id))
 OR (a.destination_company_id=po.company_id AND a.payload#>>'{diagnostic,originalDestinationPoId}'=po.id::text)
LEFT JOIN LATERAL (
 SELECT x AS row FROM jsonb_array_elements(a.payload#>'{diagnostic,partial,rows}') x
 WHERE (po.company_id=a.source_company_id AND x->>'sourceLineId'=l.id::text)
 OR (po.company_id=a.destination_company_id AND x->>'destinationLineId'=l.id::text)
) returned ON true
WHERE returned.row IS NULL OR l.quantity>(returned.row->>'quantity')::numeric;

CREATE VIEW public.ic_receipt_amendment_retired_vouchers WITH (security_invoker=true) AS
SELECT v.id,v.company_id FROM public.ic_receipt_amendment_effective a
CROSS JOIN LATERAL jsonb_array_elements(a.payload->'ledgerTransitions') leg
JOIN public.vouchers v ON v.id::text=leg#>>'{before,id}'
 AND v.company_id::text=leg#>>'{before,companyId}' AND v.deleted_at IS NOT NULL
 AND v.voucher_number=leg#>>'{after,voucherNumber}'
WHERE leg#>>'{after,deletedAt}' IS NOT NULL;

CREATE VIEW public.ic_effective_containers WITH (security_invoker=true) AS
SELECT c.agent,c.bl_docs,c.border_date,
 CASE WHEN a.event_id IS NULL THEN c.charges_total ELSE (c.charges_total-(a.payload#>>'{diagnostic,partial,documentCredit}')::numeric)::numeric(20,2) END AS charges_total,
 c.company_id,c.container_number,c.created_at,c.deleted_at,c.doc_received,c.docs_sent_date,c.duty_fee,c.eta,c.eta_source,c.freight_status,
 CASE WHEN a.event_id IS NULL THEN c.grand_total ELSE (a.payload->>'amendedTotal')::numeric(20,2) END AS grand_total,
 c.id,c.import_date,c.item_name,
 CASE WHEN a.event_id IS NULL THEN c.items_total ELSE (c.items_total-(a.payload#>>'{diagnostic,partial,goodsCredit}')::numeric)::numeric(20,2) END AS items_total,
 c.json_cargo_error,c.json_cargo_last_checked_at,c.json_cargo_tracking_status,c.number_plate,c.offload_date,c.port_departure_date,c.rate_per_kg,c.shop_name,c.status,c.supplier_id,c.total_kg,
 c.tracking_auto_update,c.tracking_carrier_hint,c.tracking_changed_at,c.tracking_description,c.tracking_detected_carrier,c.tracking_enabled,c.tracking_error,c.tracking_fallback_reason,c.tracking_fallback_used,c.tracking_last_checked_at,c.tracking_last_description,c.tracking_last_event_date,c.tracking_last_location,c.tracking_last_skip_reason,c.tracking_last_status,c.tracking_link,c.tracking_location,c.tracking_next_check_at,c.tracking_provider,c.transport_fee,c.transporter
FROM public.containers c LEFT JOIN public.ic_receipt_amendment_effective a ON a.source_company_id=c.company_id
 AND a.trade_id IN(SELECT t.id FROM public.intercompany_trades t WHERE t.physical_container_id=c.id AND t.source_company_id=c.company_id);

CREATE VIEW public.ic_effective_container_charges WITH (security_invoker=true) AS
SELECT CASE WHEN a.event_id IS NOT NULL AND cc.charge_type='Document Charges'
 THEN (a.payload#>>'{diagnostic,partial,documentCharges}')::numeric(20,2) ELSE cc.amount END AS amount,
 cc.charge_name,cc.charge_type,cc.container_id,cc.created_at,cc.id,cc.ledger_account_id
FROM public.container_charges cc JOIN public.containers c ON c.id=cc.container_id
LEFT JOIN public.ic_receipt_amendment_effective a ON a.source_company_id=c.company_id
 AND a.trade_id IN(SELECT t.id FROM public.intercompany_trades t WHERE t.physical_container_id=c.id AND t.source_company_id=c.company_id);
