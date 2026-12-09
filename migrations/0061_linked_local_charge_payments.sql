-- Linked offload local charges are posted like the ordinary offload: one
-- Payment voucher per charge ("Duties paid for <container>", "Transport charges
-- paid for <container>", ...). This migration
--  1. records each receipt's local charge Payment vouchers in a new immutable table;
--  2. lets the receipt guard, the historical voucher guard and the Suspend/Restore
--     hold accept that set of vouchers;
--  3. converts existing single local charge Journals into one Payment per charge.
--     Amounts, accounts, dates and optional flags are unchanged. A receipt whose
--     journal was already compensated, reversed, changed or sits in a closed
--     accounting period is left as it is (reported with NOTICE).

CREATE TABLE public.intercompany_receipt_local_charge_vouchers (
  id serial PRIMARY KEY,
  trade_id integer NOT NULL REFERENCES public.intercompany_trades(id) ON DELETE RESTRICT,
  destination_company_id integer NOT NULL,
  position integer NOT NULL,
  kind text NOT NULL,
  amount numeric(20,2) NOT NULL,
  voucher_id integer NOT NULL REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ic_receipt_local_charge_voucher_one UNIQUE (voucher_id),
  CONSTRAINT ic_receipt_local_charge_position_one UNIQUE (trade_id, position)
);

CREATE FUNCTION public.ic_receipt_local_charge_vouchers_guard()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Linked local charge vouchers cannot be edited or deleted'; END IF;
  IF NEW.position<0 OR NEW.amount<=0 OR NEW.kind NOT IN ('duties','transport','additional') THEN
    RAISE EXCEPTION 'Invalid linked local charge voucher';
  END IF;
  IF EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=NEW.trade_id)
     AND COALESCE(current_setting('app.linked_local_charge_split', true),'')<>'on' THEN
    RAISE EXCEPTION 'Local charge vouchers must be recorded before the linked receipt';
  END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER ic_receipt_local_charge_vouchers_guard BEFORE INSERT OR UPDATE OR DELETE
  ON public.intercompany_receipt_local_charge_vouchers
  FOR EACH ROW EXECUTE FUNCTION public.ic_receipt_local_charge_vouchers_guard();

-- Local charge Payment vouchers are protected like the original local journal.
-- Only this migration's conversion (transaction-local setting) may reshape them.
CREATE OR REPLACE FUNCTION public.properties_historical_posted_voucher(vid integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT vid IS NOT NULL AND NOT (
   COALESCE(current_setting('app.linked_local_charge_split', true),'')='on'
   AND (EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid)
     OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=vid))
 ) AND (EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
    AND e.payload#>'{manifest,postedVoucherIds}' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.state='completed' AND vid=ANY(r.posted_voucher_ids) AND public.properties_historical_trade_origin(r.trade_id))
 OR EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid)
 OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=vid)
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-parent-credit-handover-committed' AND e.payload->'postedVoucherIds' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-freight-account-handover'
   AND (e.payload->'postedVoucherIds' @> jsonb_build_array(vid) OR e.payload->'originalVoucherIds' @> jsonb_build_array(vid))))
$fn$;

-- Suspend/Restore hold: the optional flag of any of the receipt's local charge vouchers.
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
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;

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
    -- One Payment voucher per local charge (duties, transport, additional),
    -- recorded in intercompany_receipt_local_charge_vouchers before the receipt.
    -- Position 0 is the receipt's local_charge_voucher_id.
    IF origin IS DISTINCT FROM 'historical-po'
      OR NOT EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        WHERE c.trade_id=NEW.trade_id AND c.position=0 AND c.voucher_id=NEW.local_charge_voucher_id)
      OR (SELECT COALESCE(sum(c.amount),0) FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id)<>NEW.local_charge_total
      OR (SELECT count(*) FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id)
         <>(SELECT COALESCE(max(c.position),-1)+1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id)
      OR EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=NEW.trade_id AND (
          c.destination_company_id<>NEW.destination_company_id
          OR public.properties_historical_journal_ok(c.voucher_id,NEW.destination_company_id,NEW.posting_date,'Payment',c.amount) IS DISTINCT FROM TRUE
          OR (SELECT count(*) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>2
          OR (SELECT COALESCE(sum(e.debit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>c.amount
          OR (SELECT COALESCE(sum(e.credit_amount),0) FROM public.voucher_entries e WHERE e.voucher_id=c.voucher_id)<>c.amount))
      OR EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        JOIN public.voucher_entries e ON e.voucher_id=c.voucher_id
        LEFT JOIN public.ledger_accounts x ON x.id=e.ledger_account_id
        WHERE c.trade_id=NEW.trade_id AND (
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

-- Same allocation rule as server/services/accounting/voucherNumbering.ts.
CREATE FUNCTION public.ic_split_payment_voucher_number(company integer, day date) RETURNS text
LANGUAGE plpgsql AS $fn$
DECLARE yr integer := extract(year FROM day)::integer; last bigint; nxt bigint; candidate text;
  pattern text := '^PV-'||company||'-'||extract(year FROM day)::integer||'-[0-9]{6,}$';
BEGIN
  SELECT last_value INTO last FROM public.voucher_number_sequences
    WHERE company_id=company AND prefix='PV' AND year=yr FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.voucher_number_sequences (company_id, prefix, year, last_value)
    SELECT company,'PV',yr,COALESCE(MAX(substring(s.n FROM '([0-9]+)$')::bigint),0)
      FROM (SELECT voucher_number AS n FROM public.vouchers WHERE company_id=company AND voucher_number ~ pattern
            UNION ALL SELECT original_voucher_number FROM public.vouchers WHERE company_id=company AND original_voucher_number ~ pattern) s
    ON CONFLICT (company_id, prefix, year) DO NOTHING;
    SELECT last_value INTO last FROM public.voucher_number_sequences
      WHERE company_id=company AND prefix='PV' AND year=yr FOR UPDATE;
  END IF;
  nxt := last + 1;
  LOOP
    candidate := 'PV-'||company||'-'||yr||'-'||lpad(nxt::text,6,'0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.vouchers WHERE voucher_number=candidate
      OR (company_id=company AND original_voucher_number=candidate));
    nxt := nxt + 1;
  END LOOP;
  UPDATE public.voucher_number_sequences SET last_value=nxt, updated_at=now()
    WHERE company_id=company AND prefix='PV' AND year=yr;
  RETURN candidate;
END $fn$;

-- Converts every remaining single local charge Journal; returns how many receipts it converted.
CREATE FUNCTION public.ic_split_linked_local_charge_journals() RETURNS integer
LANGUAGE plpgsql AS $convert$
DECLARE
  converted integer := 0;
  prior_maintenance text := COALESCE(current_setting('app.company_scope_maintenance', true),'');
  prior_company text := COALESCE(current_setting('app.current_company_id', true),'');
  rec record; v record; charge jsonb; n integer; i integer; target integer; label text; phrase text;
  entry_ids integer[]; amounts numeric[]; cols text; closed boolean;
BEGIN
  SELECT string_agg(quote_ident(column_name), ',' ORDER BY ordinal_position) INTO cols
    FROM information_schema.columns
   WHERE table_schema='public' AND table_name='vouchers' AND is_generated='NEVER' AND identity_generation IS NULL
     AND column_name NOT IN ('id','voucher_number','voucher_type','description','total_amount');
  PERFORM set_config('app.linked_local_charge_split','on',true);
  -- Tenant row policies: this one-off repair reads every company's receipts,
  -- then writes each receipt under its own destination company.
  PERFORM set_config('app.company_scope_maintenance','on',true);
  IF prior_company='' THEN PERFORM set_config('app.current_company_id','0',true); END IF;
  FOR rec IN
    SELECT r.id AS receipt_id, r.trade_id, r.destination_company_id AS company_id, r.local_charge_voucher_id AS voucher_id,
           r.local_charge_total, c.container_number, a.payload->'localCharges' AS charges
      FROM public.intercompany_destination_receipts r
      JOIN public.intercompany_trades t ON t.id=r.trade_id
      JOIN public.containers c ON c.id=t.physical_container_id
      JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id::text
        AND a.event_type='intercompany-destination-stock-received'
     WHERE r.local_charge_total>0 AND r.local_charge_voucher_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers x WHERE x.trade_id=r.trade_id)
     ORDER BY r.id
  LOOP
    PERFORM set_config('app.current_company_id',rec.company_id::text,true);
    SELECT * INTO v FROM public.vouchers WHERE id=rec.voucher_id FOR UPDATE;
    n := CASE WHEN jsonb_typeof(rec.charges)='array' THEN jsonb_array_length(rec.charges) ELSE 0 END;
    SELECT array_agg(e.id ORDER BY e.id), array_agg(COALESCE(NULLIF(e.debit_amount,0),e.credit_amount) ORDER BY e.id)
      INTO entry_ids, amounts FROM public.voucher_entries e WHERE e.voucher_id=v.id;
    BEGIN
      PERFORM public.erp_assert_accounting_date_open(v.company_id, v.voucher_date);
      PERFORM public.erp_assert_accounting_date_open(v.company_id, v.effective_date);
      closed := false;
    EXCEPTION WHEN OTHERS THEN closed := true;
    END;
    IF v.id IS NULL OR v.voucher_type<>'Journal' OR v.deleted_at IS NOT NULL OR v.reversal_of_voucher_id IS NOT NULL OR closed
       OR n=0 OR COALESCE(array_length(entry_ids,1),0)<>2*n
       OR EXISTS (SELECT 1 FROM public.vouchers rv WHERE rv.reversal_of_voucher_id=v.id)
       OR EXISTS (SELECT 1 FROM public.accounting_posting_requests p WHERE p.company_id=v.company_id
            AND p.source_type='ic-linked-receipt-compensation' AND p.source_id LIKE v.id::text||':%') THEN
      RAISE NOTICE 'Linked receipt % local charges left as journal % (unsupported, compensated or closed period)', rec.receipt_id, rec.voucher_id;
      CONTINUE;
    END IF;
    FOR i IN 0..n-1 LOOP
      charge := rec.charges->i;
      IF amounts[2*i+1]<>(charge->>'amount')::numeric OR amounts[2*i+2]<>(charge->>'amount')::numeric
         OR NOT EXISTS (SELECT 1 FROM public.voucher_entries e WHERE e.id=entry_ids[2*i+1] AND e.debit_amount>0)
         OR NOT EXISTS (SELECT 1 FROM public.voucher_entries e WHERE e.id=entry_ids[2*i+2] AND e.credit_amount>0
              AND e.ledger_account_id=(charge->>'creditAccountId')::integer) THEN
        RAISE EXCEPTION 'Linked receipt % local charge journal % does not match its charge evidence', rec.receipt_id, rec.voucher_id;
      END IF;
    END LOOP;
    FOR i IN 0..n-1 LOOP
      charge := rec.charges->i;
      label := CASE charge->>'kind' WHEN 'duties' THEN 'Duties' WHEN 'transport' THEN 'Transport charges'
        ELSE COALESCE(NULLIF(btrim(charge->>'description'),''),'Additional charges') END;
      phrase := label||' paid for '||rec.container_number;
      IF i=0 THEN
        target := v.id;
        UPDATE public.vouchers SET voucher_type='Payment', voucher_number=public.ic_split_payment_voucher_number(v.company_id,v.voucher_date),
          description=phrase, total_amount=(charge->>'amount')::numeric WHERE id=v.id;
      ELSE
        EXECUTE format('INSERT INTO public.vouchers (%s, voucher_number, voucher_type, description, total_amount)
          SELECT %s, $1, ''Payment'', $2, $3 FROM public.vouchers WHERE id=$4 RETURNING id', cols, cols)
          INTO target USING public.ic_split_payment_voucher_number(v.company_id,v.voucher_date), phrase, (charge->>'amount')::numeric, v.id;
        UPDATE public.voucher_entries SET voucher_id=target WHERE id IN (entry_ids[2*i+1],entry_ids[2*i+2]);
      END IF;
      UPDATE public.voucher_entries SET narration=phrase WHERE id IN (entry_ids[2*i+1],entry_ids[2*i+2]);
      INSERT INTO public.accounting_posting_requests (company_id, source_type, source_id, idempotency_key, request_fingerprint, voucher_id)
      VALUES (v.company_id,'ic-linked-local-offload-charge',rec.trade_id||':'||i,
        'ic-linked-local-offload-charge:'||rec.trade_id||':'||i,
        encode(sha256(convert_to('split:'||rec.receipt_id||':'||i,'UTF8')),'hex'),target)
      ON CONFLICT (company_id, idempotency_key) DO NOTHING;
      INSERT INTO public.intercompany_receipt_local_charge_vouchers (trade_id, destination_company_id, position, kind, amount, voucher_id)
      VALUES (rec.trade_id, rec.company_id, i, charge->>'kind', (charge->>'amount')::numeric, target);
    END LOOP;
    converted := converted + 1;
  END LOOP;
  PERFORM set_config('app.linked_local_charge_split','',true);
  PERFORM set_config('app.company_scope_maintenance',prior_maintenance,true);
  PERFORM set_config('app.current_company_id',prior_company,true);
  RETURN converted;
END $convert$;

-- The deferred voucher and receipt guards run at COMMIT, after the function has
-- restored its settings: keep company scope maintenance on for the whole
-- migration transaction so they can read the converted rows.
SELECT set_config('app.company_scope_maintenance','on',true);
SELECT public.ic_split_linked_local_charge_journals();
