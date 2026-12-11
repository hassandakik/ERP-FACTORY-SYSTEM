-- Destination-only offload costs are distinct from the confirmed Properties resale.
-- Existing receipts retain their original zero additional charge total.
ALTER TABLE public.intercompany_destination_receipts
  ADD COLUMN local_charge_total numeric(20,2) NOT NULL DEFAULT 0,
  ADD COLUMN local_charge_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT;
ALTER TABLE public.intercompany_destination_receipts
  ADD CONSTRAINT ic_receipt_local_charge_check CHECK (
    (local_charge_total=0 AND local_charge_voucher_id IS NULL) OR
    (local_charge_total>0 AND local_charge_voucher_id IS NOT NULL
      AND local_charge_voucher_id IS DISTINCT FROM receipt_voucher_id)),
  ADD CONSTRAINT ic_receipt_local_charge_voucher_uq UNIQUE(local_charge_voucher_id);

CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE t RECORD; p RECORD; v RECORD; l RECORD; a RECORD; actual NUMERIC(20,2); n INTEGER;
DECLARE origin TEXT; historic_mode TEXT; historic_basis_id INTEGER;
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Confirmed intercompany receipt cannot be edited or deleted'; END IF;
  SELECT * INTO t FROM intercompany_trades WHERE id=NEW.trade_id;
  SELECT b.origin_kind INTO origin FROM intercompany_import_batch_containers bc JOIN intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=NEW.trade_id;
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
  IF NEW.local_charge_total>0 THEN
    IF origin IS DISTINCT FROM 'historical-po'
      OR public.properties_historical_journal_ok(NEW.local_charge_voucher_id,NEW.destination_company_id,NEW.posting_date,'Journal',NEW.local_charge_total) IS DISTINCT FROM TRUE
      OR NOT EXISTS (SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id=NEW.local_charge_voucher_id AND e.debit_amount>0)
      OR (SELECT COALESCE(sum(e.debit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=NEW.local_charge_voucher_id)<>NEW.local_charge_total
      OR (SELECT COALESCE(sum(e.credit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=NEW.local_charge_voucher_id)<>NEW.local_charge_total
      OR EXISTS (SELECT 1 FROM public.voucher_entries e LEFT JOIN public.ledger_accounts x ON x.id=e.ledger_account_id
        WHERE e.voucher_id=NEW.local_charge_voucher_id AND (
          x.id IS NULL OR x.company_id<>NEW.destination_company_id OR x.active IS DISTINCT FROM TRUE OR x.deleted_at IS NOT NULL
          OR e.supplier_id IS NOT NULL
          OR NOT ((COALESCE(e.debit_amount,0)>0 AND COALESCE(e.credit_amount,0)=0 AND
            ((NEW.accounting_basis='git' AND x.id=NEW.inventory_account_id)
              OR (NEW.accounting_basis='historical-periodic' AND x.code IN ('DUTIES','TRANSPORT','ADDITIONAL_CHARGES')
                AND x.account_type IN ('Expense','Direct Expense','Indirect Expense'))))
            OR (COALESCE(e.credit_amount,0)>0 AND COALESCE(e.debit_amount,0)=0
              AND x.account_type IN ('Asset','Current Asset','Liability','Current Liability','Bank','Cash')
              AND x.id NOT IN (NEW.inventory_account_id,NEW.git_account_id)
              AND x.id IS DISTINCT FROM p.destination_payable_account_id
              AND NOT EXISTS (SELECT 1 FROM public.intercompany_account_links k WHERE k.active
                 AND x.id IN (k.source_ledger_account_id,k.dest_ledger_account_id))
              AND NOT EXISTS (SELECT 1 FROM public.company_settings s WHERE s.company_id=NEW.destination_company_id
                 AND s.parent_credit_account_id=x.id)
              AND NOT EXISTS (SELECT 1 FROM public.properties_cutover_reporting_pairs z
                 WHERE x.id IN (z.left_ledger_account_id,z.right_ledger_account_id))))
          )) THEN
      RAISE EXCEPTION 'Linked local receipt charges require exact destination-only journal accounts and amounts';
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

CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_totals()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE receipt_id_to_check BIGINT; r RECORD; total NUMERIC(20,2);
BEGIN
  IF TG_TABLE_NAME='intercompany_destination_receipts' THEN
    receipt_id_to_check := NEW.id;
  ELSE
    receipt_id_to_check := NEW.receipt_id;
  END IF;
  SELECT landed_cost, local_charge_total, trade_id INTO r FROM intercompany_destination_receipts WHERE id=receipt_id_to_check;
  SELECT COALESCE(SUM(landed_value),0) INTO total
     FROM intercompany_destination_receipt_items WHERE receipt_id=receipt_id_to_check;
  IF r.landed_cost IS NULL OR r.landed_cost+r.local_charge_total<>total THEN
    RAISE EXCEPTION 'All received destination item values must equal confirmed linked GIT cost';
  END IF;
  -- Matching the total is insufficient: a missing zero-cost/free PO item
  -- would otherwise never enter destination stock, even though the GL balances.
  IF EXISTS (
    SELECT DISTINCT li.stock_item_id
    FROM intercompany_trades t
    JOIN po_line_items li ON li.po_id=t.destination_po_id
    WHERE t.id=r.trade_id
    EXCEPT
    SELECT ri.stock_item_id FROM intercompany_destination_receipt_items ri
    WHERE ri.receipt_id=receipt_id_to_check
  ) THEN
    RAISE EXCEPTION 'Destination receipt items must cover all linked purchase stock items';
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.properties_historical_posted_voucher(vid integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT vid IS NOT NULL AND (EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
    AND e.payload#>'{manifest,postedVoucherIds}' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.state='completed' AND vid=ANY(r.posted_voucher_ids) AND public.properties_historical_trade_origin(r.trade_id))
 OR EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid))
$function$;
