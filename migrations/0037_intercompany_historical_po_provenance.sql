-- Existing Excel imports are unchanged. Historical conversions refer to an
-- actual canonical database-evidence manifest and the original ERP PO line,
-- never a fabricated spreadsheet row. Schema expansion only; no PO migration.
ALTER TABLE public.intercompany_import_batches
  ADD COLUMN origin_kind text NOT NULL DEFAULT 'excel';
ALTER TABLE public.intercompany_import_batches
  ADD CONSTRAINT ic_import_origin_kind_check CHECK (origin_kind IN ('excel', 'historical-po'));

ALTER TABLE public.intercompany_trade_line_links
  ALTER COLUMN original_excel_row DROP NOT NULL,
  ADD COLUMN original_po_line_id integer;
ALTER TABLE public.intercompany_trade_line_links
  ADD CONSTRAINT ic_trade_line_origin_check CHECK ((original_excel_row IS NULL) <> (original_po_line_id IS NULL)),
  ADD CONSTRAINT ic_trade_line_original_po_check CHECK (original_po_line_id IS NULL OR original_po_line_id = destination_line_id);

-- Historical periodic receipts move only stock. Existing Excel/GIT receipts
-- keep the exact original journal requirement; the old data defaults to git.
ALTER TABLE public.intercompany_destination_receipts
  ADD COLUMN accounting_basis text NOT NULL DEFAULT 'git';
ALTER TABLE public.intercompany_destination_receipts
  ALTER COLUMN receipt_voucher_id DROP NOT NULL;
ALTER TABLE public.intercompany_destination_receipts
  ADD CONSTRAINT ic_receipt_accounting_basis_check CHECK (
    (accounting_basis='git' AND receipt_voucher_id IS NOT NULL) OR
    (accounting_basis='historical-periodic' AND receipt_voucher_id IS NULL)
  );
CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
DECLARE t RECORD; p RECORD; v RECORD; l RECORD; a RECORD; actual NUMERIC(20,2); n INTEGER;
DECLARE origin TEXT; historic_mode TEXT; historic_basis_id INTEGER; historic_voucher INTEGER;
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
    SELECT po.voucher_id INTO historic_voucher FROM purchase_orders po WHERE po.id=t.destination_po_id AND po.company_id=NEW.destination_company_id;
    IF historic_voucher IS NULL OR NOT EXISTS(SELECT 1 FROM vouchers q WHERE q.id=historic_voucher AND q.company_id=NEW.destination_company_id
         AND q.voucher_type='Purchase' AND q.currency='USD' AND q.deleted_at IS NULL AND NOT q.optional
         AND q.reversal_of_voucher_id IS NULL AND q.total_amount=NEW.landed_cost AND COALESCE(q.effective_date,q.voucher_date)<=NEW.posting_date)
       OR EXISTS(SELECT 1 FROM vouchers q WHERE q.reversal_of_voucher_id=historic_voucher AND q.deleted_at IS NULL AND NOT q.optional)
       OR NOT ic_phase5_exact_cancel_journal(historic_voucher,'ledger',historic_basis_id,'supplier',p.destination_supplier_id,NEW.landed_cost) THEN
      RAISE EXCEPTION 'Periodic historical receipt requires the original verified Purchases/supplier posting';
    END IF;
    RETURN NEW;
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
END $fn$;

-- Historical cancellation releases the new internal resale using the original
-- destination basis. Never reverse the archived original supplier invoice.
CREATE OR REPLACE FUNCTION public.ic_phase5_cancellation_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
DECLARE t RECORD; p RECORD; v1 RECORD; v2 RECORD; v3 RECORD;
DECLARE origin TEXT; historic_mode TEXT; basis_id INTEGER;
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Intercompany cancellation evidence cannot be modified'; END IF;
  IF current_setting('erp.ic_phase5_cancel',true) IS DISTINCT FROM NEW.trade_id::text THEN
    RAISE EXCEPTION 'Cancellation evidence requires the same atomic cancellation transaction';
  END IF;
  SELECT * INTO t FROM intercompany_trades WHERE id=NEW.trade_id;
  SELECT * INTO p FROM intercompany_relationship_policies WHERE id=NEW.relationship_id;
  SELECT * INTO v1 FROM vouchers WHERE id=NEW.source_sale_reversal_voucher_id;
  SELECT * INTO v2 FROM vouchers WHERE id=NEW.source_cost_reversal_voucher_id;
  SELECT * INTO v3 FROM vouchers WHERE id=NEW.destination_git_reversal_voucher_id;
  IF t.id IS NULL OR p.id IS NULL OR t.state<>'active' OR t.version<>NEW.expected_version
    OR t.relationship_id<>NEW.relationship_id
    OR t.source_company_id<>NEW.source_company_id OR t.destination_company_id<>NEW.destination_company_id
    OR v1.id IS NULL OR v2.id IS NULL OR v3.id IS NULL
    OR v1.id=v2.id OR v1.id=v3.id OR v2.id=v3.id
    OR v1.company_id<>NEW.source_company_id OR v2.company_id<>NEW.source_company_id
    OR v3.company_id<>NEW.destination_company_id
    OR v1.voucher_type<>'Journal' OR v2.voucher_type<>'Journal' OR v3.voucher_type<>'Journal'
    OR v1.deleted_at IS NOT NULL OR v2.deleted_at IS NOT NULL OR v3.deleted_at IS NOT NULL
    OR v1.total_amount<>NEW.landed_cost OR v2.total_amount<>NEW.landed_cost
    OR v3.total_amount<>NEW.landed_cost
    OR p.source_receivable_account_id IS NULL OR p.source_sales_account_id IS NULL
    OR p.source_cost_account_id IS NULL OR p.source_purchase_account_id IS NULL
    OR p.destination_git_account_id IS NULL OR p.destination_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Cancellation requires exact original-pair balanced voucher evidence';
  END IF;
  basis_id := p.destination_git_account_id;
  SELECT b.origin_kind INTO origin FROM intercompany_import_batch_containers bc JOIN intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=t.id;
  IF origin='historical-po' THEN
    SELECT e.payload#>>'{manifest,periodicEvidence,mode}' INTO historic_mode FROM intercompany_audit_events e
      WHERE e.event_type='properties-historical-otw-converted' AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id
        AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
    IF NOT FOUND THEN RAISE EXCEPTION 'Historical cancellation requires original conversion provenance'; END IF;
    IF historic_mode IS NOT NULL THEN
      IF historic_mode NOT IN ('legacy-periodic','legacy-subsidiary-periodic') OR
         EXISTS(SELECT 1 FROM gl_inventory_cutovers WHERE company_id=NEW.destination_company_id) THEN
        RAISE EXCEPTION 'Historical cancellation accounting basis requires reconciliation';
      END IF;
      SELECT (e.payload#>>'{manifest,periodicEvidence,purchaseAccountId}')::integer INTO basis_id
        FROM intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
        AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
      IF basis_id IS NULL OR NOT EXISTS(SELECT 1 FROM ledger_accounts a WHERE a.id=basis_id AND a.company_id=NEW.destination_company_id
         AND a.code='PURCHASES' AND a.active AND a.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Historical cancellation requires original periodic Purchases account';
      END IF;
    END IF;
  END IF;
  IF NOT ic_phase5_exact_cancel_journal(v1.id,'ledger',p.source_sales_account_id,
      'ledger',p.source_receivable_account_id,NEW.landed_cost)
    OR NOT ic_phase5_exact_cancel_journal(v2.id,'ledger',p.source_purchase_account_id,
      'ledger',p.source_cost_account_id,NEW.landed_cost)
    OR NOT ic_phase5_exact_cancel_journal(v3.id,'supplier',p.destination_supplier_id,
      'ledger',basis_id,NEW.landed_cost) THEN
    RAISE EXCEPTION 'Cancellation reversal journal lines must exactly offset the original pair';
  END IF;
  IF NEW.released_credit IS DISTINCT FROM (
      SELECT COALESCE(SUM(-allocation.amount),0)::numeric
      FROM intercompany_payment_allocations allocation
      WHERE allocation.trade_id=NEW.trade_id AND allocation.allocation_kind='cancel_release'
    ) THEN
    RAISE EXCEPTION 'Cancellation credit evidence must match original pair release rows';
  END IF;
  IF EXISTS(SELECT 1 FROM intercompany_destination_receipts WHERE trade_id=NEW.trade_id)
     OR EXISTS(SELECT 1 FROM intercompany_shared_charge_allocations
       WHERE trade_id=NEW.trade_id AND amount<>0) THEN
    RAISE EXCEPTION 'Received stock or unreassigned shared invoice charge prevents cancellation';
  END IF;
  RETURN NEW;
END $fn$;
