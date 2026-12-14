-- Receipt-scoped local charge generations retain retired payment history.
-- The permanent same-day void reuses the verified periodic stock hold and
-- does not rewrite original purchases, supplier balances or receipt evidence.
ALTER TABLE public.intercompany_receipt_local_charge_vouchers ADD COLUMN receipt_generation text NOT NULL DEFAULT '';
ALTER TABLE public.intercompany_receipt_local_charge_vouchers DROP CONSTRAINT ic_receipt_local_charge_position_one;
ALTER TABLE public.intercompany_receipt_local_charge_vouchers ADD CONSTRAINT ic_receipt_local_charge_position_one UNIQUE (trade_id, receipt_generation, "position");

CREATE OR REPLACE FUNCTION public.ic_receipt_local_charge_vouchers_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Linked local charge vouchers cannot be edited or deleted'; END IF;
  IF NEW.position<0 OR NEW.amount<=0 OR NEW.kind NOT IN ('duties','transport','additional') THEN
    RAISE EXCEPTION 'Invalid linked local charge voucher';
  END IF;
  PERFORM 1 FROM public.intercompany_trades WHERE id=NEW.trade_id FOR UPDATE;
  IF COALESCE(current_setting('app.linked_local_charge_split', true),'')<>'on' THEN
    IF EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=NEW.trade_id AND public.ic_linked_receipt_is_active(r.id))
      OR EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=NEW.trade_id AND r.request_key=NEW.receipt_generation)
      OR (EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=NEW.trade_id)
        AND NEW.receipt_generation !~ '^[A-Za-z0-9._:-]{8,128}
  RETURN NEW;
END $function$
)
      OR (NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=NEW.trade_id)
        AND NEW.receipt_generation<>'') THEN
      RAISE EXCEPTION 'Local charge vouchers must belong to a new unreceived receipt generation';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE t RECORD; p RECORD; v RECORD; l RECORD; a RECORD; actual NUMERIC(20,2); n INTEGER;
DECLARE origin TEXT; historic_mode TEXT; historic_basis_id INTEGER; charge_generation TEXT;
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Confirmed intercompany receipt cannot be edited or deleted'; END IF;
  SELECT * INTO t FROM intercompany_trades WHERE id=NEW.trade_id;
  SELECT b.origin_kind INTO origin FROM intercompany_import_batch_containers bc JOIN intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation;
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
  -- The base resale and its original receipt voucher still reconcile exactly.
  -- Only a separate, local, balanced charge journal may augment inventory value.
  charge_generation:=CASE WHEN EXISTS (SELECT 1 FROM public.intercompany_destination_receipts prior WHERE prior.trade_id=NEW.trade_id)
    THEN NEW.request_key ELSE '' END;
  IF NEW.local_charge_total=0 AND EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
    WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation) THEN
    RAISE EXCEPTION 'A zero-charge receipt cannot have local payment vouchers';
  END IF;
  IF NEW.local_charge_total>0 THEN
    -- One Payment voucher per local charge (duties, transport, additional),
    -- recorded in intercompany_receipt_local_charge_vouchers before the receipt.
    -- Position 0 is the receipt's local_charge_voucher_id.
    IF (origin IS DISTINCT FROM 'historical-po' AND (
      origin IS DISTINCT FROM 'excel' OR NEW.accounting_basis IS DISTINCT FROM 'git'
      OR NOT EXISTS (
        SELECT 1 FROM public.intercompany_import_batch_containers bc
        JOIN public.intercompany_import_batches b ON b.id=bc.batch_id
        WHERE bc.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation AND b.origin_kind='excel' AND b.state='confirmed'
          AND b.source_company_id=t.source_company_id AND bc.destination_company_id=NEW.destination_company_id
          AND bc.physical_container_id=t.physical_container_id AND bc.confirmed_landed_cost=NEW.landed_cost
      )
      OR EXISTS (SELECT 1 FROM public.intercompany_destination_receipts prior WHERE prior.trade_id=NEW.trade_id)
      OR EXISTS (
        SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation AND NOT EXISTS (
          SELECT 1 FROM public.accounting_posting_requests req
          JOIN public.vouchers pay ON pay.id=req.voucher_id AND pay.company_id=req.company_id
          WHERE req.company_id=NEW.destination_company_id AND req.voucher_id=c.voucher_id
            AND req.source_type='ic-linked-local-offload-charge' AND req.source_id=NEW.trade_id::text||':'||c.position::text
            AND pay.posted_by_engine AND pay.source_module='INTERCOMPANY_CONTAINER'
        ))
      ))
      OR NOT EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation AND c.position=0 AND c.voucher_id=NEW.local_charge_voucher_id)
      OR (SELECT COALESCE(sum(c.amount),0) FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation)<>NEW.local_charge_total
      OR (SELECT count(*) FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation)
         <>(SELECT COALESCE(max(c.position),-1)+1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation)
      OR EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation AND (
          c.destination_company_id<>NEW.destination_company_id
          OR public.properties_historical_journal_ok(c.voucher_id,NEW.destination_company_id,NEW.posting_date,'Payment',c.amount) IS DISTINCT FROM TRUE
          OR (SELECT count(*) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>2
          OR (SELECT COALESCE(sum(e.debit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>c.amount
          OR (SELECT COALESCE(sum(e.credit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>c.amount))
      OR EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        JOIN public.voucher_entries e ON e.voucher_id=c.voucher_id
        LEFT JOIN public.ledger_accounts x ON x.id=e.ledger_account_id
        WHERE c.trade_id=NEW.trade_id AND c.receipt_generation=charge_generation AND (
          x.id IS NULL OR x.company_id<>NEW.destination_company_id OR x.active IS DISTINCT FROM TRUE OR x.deleted_at IS NOT NULL
          OR e.supplier_id IS NOT NULL
          OR NOT ((COALESCE(e.debit_amount,0)>0 AND COALESCE(e.credit_amount,0)=0 AND
            ((NEW.accounting_basis='git' AND x.id=NEW.inventory_account_id)
              OR (NEW.accounting_basis='historical-periodic' AND x.code IN ('DUTIES','TRANSPORT','ADDITIONAL_CHARGES')
                AND x.account_type IN ('Expense','Direct Expense','Indirect Expense'))))
            OR (COALESCE(e.credit_amount,0)>0 AND COALESCE(e.debit_amount,0)=0
              AND x.account_type IN ('Asset','Current Asset','Liability','Current Liability','Bank','Cash','Loans')
              AND x.id NOT IN (NEW.inventory_account_id,NEW.git_account_id)
              AND x.id IS DISTINCT FROM p.destination_payable_account_id
              AND NOT EXISTS (SELECT 1 FROM public.intercompany_account_links k WHERE k.active
                 AND x.id IN (k.source_ledger_account_id,k.dest_ledger_account_id))
              AND NOT EXISTS (SELECT 1 FROM public.company_settings s WHERE s.company_id=NEW.destination_company_id
                 AND s.parent_credit_account_id=x.id)
              AND NOT EXISTS (SELECT 1 FROM public.properties_cutover_reporting_pairs z
                 WHERE x.id IN (z.left_ledger_account_id,z.right_ledger_account_id))))
          )) THEN
      RAISE EXCEPTION 'Linked local receipt charges require one exact destination-only Payment voucher per charge';
    END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_posted_voucher()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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

CREATE OR REPLACE FUNCTION public.ic_linked_receipt_reversal_event_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE r public.intercompany_destination_receipts%ROWTYPE;
DECLARE t public.intercompany_trades%ROWTYPE;
DECLARE day_key date;
DECLARE base_inverse integer;
DECLARE local_inverse integer;
DECLARE expected_count integer;
DECLARE hold_payload jsonb;
DECLARE charge_ids integer[];
DECLARE hold_version integer;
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
  -- A same-day erroneous periodic offload is voided only after the exact
  -- verified stock hold has retired its own local liability vouchers.
  IF NEW.payload->>'mode'='periodic-same-day-void' THEN
    hold_version:=(NEW.payload->>'holdVersion')::integer;
    IF r.accounting_basis<>'historical-periodic' OR r.receipt_voucher_id IS NOT NULL
      OR base_inverse IS NOT NULL OR local_inverse IS NOT NULL OR day_key<>r.posting_date
      OR NEW.payload->>'confirmedLocalChargeCorrection' IS DISTINCT FROM 'true'
      OR EXISTS(SELECT 1 FROM public.gl_inventory_cutovers g WHERE g.company_id=r.destination_company_id)
      THEN RAISE EXCEPTION 'Only an erroneous same-day periodic offload can be permanently voided'; END IF;
    PERFORM public.erp_assert_accounting_date_open(r.destination_company_id,day_key);
    SELECT a.payload INTO hold_payload FROM public.intercompany_audit_events a
      WHERE a.event_key='ic-linked-receipt-lifecycle:'||r.id||':'||hold_version
        AND a.event_type='intercompany-linked-receipt-lifecycle'
        AND a.relationship_id=t.relationship_id AND a.source_company_id=t.source_company_id
        AND a.source_reference=t.physical_container_id::text
        AND a.payload->>'receiptId'=r.id::text AND a.payload->>'tradeId'=t.id::text
        AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
        AND a.payload->>'mode'='hold' AND a.payload->>'action'='suspend' AND a.payload->>'state'='suspended'
        AND a.payload->>'stockApplied'='true' AND a.payload->>'stockDay'=day_key::text
        AND a.payload->>'originalPostingDate'=day_key::text AND a.payload->>'heldPostingDate'=day_key::text;
    IF hold_payload IS NULL OR EXISTS(SELECT 1 FROM public.intercompany_audit_events a
      WHERE a.event_type='intercompany-linked-receipt-lifecycle' AND a.payload->>'receiptId'=r.id::text
        AND (a.payload->>'version')::integer>hold_version)
      THEN RAISE EXCEPTION 'Permanent reversal requires the current verified stock hold'; END IF;
    SELECT COALESCE(array_agg(id ORDER BY id),'{}'::integer[]) INTO charge_ids FROM (
      SELECT r.local_charge_voucher_id AS id WHERE r.local_charge_voucher_id IS NOT NULL
      UNION
      SELECT c.voucher_id FROM public.intercompany_receipt_local_charge_vouchers c
      WHERE c.trade_id=r.trade_id AND c.destination_company_id=r.destination_company_id
        AND c.receipt_generation=(SELECT first_charge.receipt_generation FROM public.intercompany_receipt_local_charge_vouchers first_charge WHERE first_charge.voucher_id=r.local_charge_voucher_id)
    ) charges;
    IF jsonb_typeof(hold_payload->'optionalVoucherIds') IS DISTINCT FROM 'array'
      OR jsonb_array_length(hold_payload->'optionalVoucherIds')<>cardinality(charge_ids)
      OR NOT (hold_payload->'optionalVoucherIds' @> to_jsonb(charge_ids))
      OR (SELECT count(*) FROM public.vouchers v WHERE v.id=ANY(charge_ids)
        AND v.company_id=r.destination_company_id AND v.optional AND v.deleted_at IS NULL
        AND v.source_module='INTERCOMPANY_CONTAINER' AND v.currency='USD'
        AND v.voucher_date=day_key AND COALESCE(v.effective_date,v.voucher_date)=day_key
        AND v.reversal_of_voucher_id IS NULL)<>cardinality(charge_ids)
      OR (SELECT COALESCE(sum(v.total_amount),0) FROM public.vouchers v WHERE v.id=ANY(charge_ids))<>r.local_charge_total
      OR EXISTS(SELECT 1 FROM public.voucher_entries e LEFT JOIN public.ledger_accounts l
        ON l.id=e.ledger_account_id AND l.company_id=e.company_id
        WHERE e.voucher_id=ANY(charge_ids) AND COALESCE(e.credit_amount,0)>0
          AND (l.id IS NULL OR l.account_type NOT IN ('Liability','Current Liability','Loans')))
      THEN RAISE EXCEPTION 'Permanent reversal requires exactly the retired local liability vouchers'; END IF;
    SELECT count(*) INTO expected_count FROM public.intercompany_destination_receipt_items WHERE receipt_id=r.id;
    IF expected_count=0 OR jsonb_typeof(hold_payload->'stock') IS DISTINCT FROM 'array'
      OR jsonb_array_length(hold_payload->'stock')<>expected_count
      OR EXISTS (
        SELECT 1 FROM public.intercompany_destination_receipt_items ri
        WHERE ri.receipt_id=r.id AND (
          NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(hold_payload->'stock') h
            JOIN public.canonical_stock_movements m ON m.id=(h->>'canonicalId')::bigint
            JOIN public.inventory i ON i.company_id=m.company_id AND i.location_id=m.location_id AND i.stock_item_id=m.stock_item_id
            WHERE h->>'stockItemId'=ri.stock_item_id::text AND h->>'movementId'=ri.canonical_movement_id::text
              AND h->>'settlementVariance'='0.00' AND h->>'shortageAdded'='0.000'
              AND (h->>'inventoryValue')::numeric=ri.value_moved
              AND m.company_id=r.destination_company_id AND m.location_id=r.location_id AND m.stock_item_id=ri.stock_item_id
              AND m.source_type='intercompany-periodic-stock-hold' AND m.source_id=r.id::text
              AND m.movement_kind='adjustment' AND m.quantity_delta=-ri.quantity
              AND round(-m.quantity_delta*m.unit_cost,2)=ri.value_moved
              AND i.quantity=(h#>>'{after,quantity}')::numeric AND i.total_value=(h#>>'{after,totalValue}')::numeric
              AND i.average_rate=(h#>>'{after,costMemory}')::numeric
              AND EXISTS (SELECT 1 FROM public.inventory_value_movements v
                WHERE v.company_id=r.destination_company_id AND v.location_id=r.location_id AND v.stock_item_id=ri.stock_item_id
                  AND v.source_type='intercompany-periodic-stock-hold' AND v.source_id=r.id::text
                  AND v.source_number='intercompany-periodic-stock-hold:'||r.id||':'||hold_version
                  AND v.movement_date=day_key AND v.quantity_delta=-ri.quantity AND v.value_delta=-ri.value_moved)
          )
          OR EXISTS (SELECT 1 FROM public.inventory_value_movements v
            WHERE v.company_id=r.destination_company_id AND v.location_id=r.location_id AND v.stock_item_id=ri.stock_item_id
              AND v.source_id=r.id::text
              AND v.source_type IN ('linked-periodic-original','intercompany-receipt-settlement','intercompany-periodic-stock-hold')
            GROUP BY v.stock_item_id HAVING sum(v.quantity_delta)<>0 OR sum(v.value_delta)<>0)
        )
      ) THEN RAISE EXCEPTION 'Permanent reversal requires exact stock quantity and value compensation'; END IF;
    RETURN NEW;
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
END $function$;
