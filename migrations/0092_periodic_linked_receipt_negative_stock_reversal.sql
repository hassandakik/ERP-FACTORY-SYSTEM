-- Permit the verified periodic receipt reversal to create an explicit negative-stock layer.

-- The original receipt quantity/value is still reversed exactly; downstream stock movements remain untouched.

-- Non-zero settlement variance, container sales, closed periods, perpetual cutover and payment guards remain protected.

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
              AND (h->>'inventoryValue')::numeric + (h->>'settlementVariance')::numeric = ri.value_moved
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