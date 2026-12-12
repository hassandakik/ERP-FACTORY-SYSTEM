-- Management posting lock: independent of fiscal profit closing.
-- No existing company is activated and no accounting voucher is posted by this migration.
CREATE TABLE public.erp_management_period_events (
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  revision integer NOT NULL,
  locked_through date,
  baseline jsonb,
  snapshot_hash text,
  actor_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, revision)
);
ALTER TABLE public.erp_management_period_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_management_period_events FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_management_period_events_company_scope_policy ON public.erp_management_period_events
  USING (erp_company_scope_matches(company_id))
  WITH CHECK (erp_company_scope_matches(company_id));

CREATE OR REPLACE FUNCTION public.erp_management_locked_through(p_company_id integer)
 RETURNS date
 LANGUAGE sql
 STABLE
AS $function$
  SELECT locked_through FROM public.erp_management_period_events
   WHERE company_id = p_company_id ORDER BY revision DESC LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.erp_assert_management_date_open(p_company_id integer, p_date date)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  locked_through date;
BEGIN
  IF p_company_id IS NULL OR p_date IS NULL THEN RETURN; END IF;
  -- No fiscal-reopen override may bypass a separate management lock.
  PERFORM pg_advisory_xact_lock_shared(74122, p_company_id);
  locked_through := public.erp_management_locked_through(p_company_id);
  IF locked_through IS NOT NULL AND p_date <= locked_through THEN
    RAISE EXCEPTION USING ERRCODE = 'EPL01',
      MESSAGE = format('ACCOUNTING_PERIOD_CLOSED: the management books are closed through %s, so an entry dated %s cannot be created, changed or deleted', locked_through, p_date),
      HINT = 'Post a linked correction in the current open period.';
  END IF;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_period_event_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  last_event record;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Management lock history is append-only';
  END IF;
  PERFORM pg_advisory_xact_lock(74122, NEW.company_id);
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id=NEW.company_id AND company_type='erp') THEN
    RAISE EXCEPTION 'Management posting locks are for ERP companies only';
  END IF;
  SELECT * INTO last_event FROM public.erp_management_period_events
    WHERE company_id=NEW.company_id ORDER BY revision DESC LIMIT 1;
  IF NEW.revision <> COALESCE(last_event.revision,0)+1 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' THEN
    RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'Management lock changed or actor/reason missing';
  END IF;
  IF NEW.locked_through IS NULL THEN
    IF last_event.locked_through IS NULL OR NEW.baseline IS NOT NULL OR NEW.snapshot_hash IS NOT NULL THEN
      RAISE EXCEPTION 'No active management lock to reopen';
    END IF;
  ELSE
    IF last_event.locked_through IS NOT NULL AND NEW.locked_through <= last_event.locked_through THEN
      RAISE EXCEPTION 'Management lock must advance or be explicitly reopened';
    END IF;
    IF NEW.baseline IS NULL OR jsonb_typeof(NEW.baseline) <> 'object' OR
       NOT (NEW.baseline ? 'netPosition' AND NEW.baseline ? 'forUs' AND NEW.baseline ? 'onUs') OR
       NEW.snapshot_hash IS NULL OR NEW.snapshot_hash !~ '^[a-f0-9]{64}$' THEN
      RAISE EXCEPTION 'A verified Net Position snapshot is required';
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_assert_accounting_date_open(p_company_id integer, p_date date)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
   DECLARE
     locked_through date;
   BEGIN
     PERFORM public.erp_assert_management_date_open(p_company_id, p_date);
     IF p_company_id IS NULL OR p_date IS NULL OR erp_closed_period_guard_bypassed() THEN
       RETURN;
     END IF;

     PERFORM pg_advisory_xact_lock_shared(74122, p_company_id);

     SELECT max(period_end_date) INTO locked_through
       FROM fiscal_period_closures
      WHERE company_id = p_company_id
        AND status = 'CLOSED';

     IF locked_through IS NOT NULL AND p_date <= locked_through THEN
       RAISE EXCEPTION USING
         ERRCODE = 'EPL01',
         MESSAGE = format(
           'ACCOUNTING_PERIOD_CLOSED: the books are closed through %s, so an entry dated %s cannot be created, changed or deleted',
           locked_through,
           p_date
         ),
         HINT = 'Post a correcting entry dated after the closed period.';
     END IF;
   END
   $function$;

CREATE OR REPLACE FUNCTION public.erp_assert_voucher_open(p_voucher_id integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
   DECLARE
     parent record;
   BEGIN
     IF p_voucher_id IS NULL THEN
       RETURN;
     END IF;
     SELECT company_id, voucher_date, effective_date INTO parent FROM vouchers WHERE id = p_voucher_id;
     -- No visible parent: an insert fails its foreign key anyway, and a cascade
     -- from a voucher delete was already checked by the vouchers trigger.
     IF NOT FOUND THEN
       RETURN;
     END IF;
     PERFORM erp_assert_accounting_date_open(parent.company_id, parent.voucher_date);
     PERFORM erp_assert_accounting_date_open(parent.company_id, parent.effective_date);
   END
   $function$;

CREATE OR REPLACE FUNCTION public.erp_assert_opening_balance_open(p_company_id integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
   DECLARE
     locked_through date;
   BEGIN
     IF p_company_id IS NULL THEN RETURN; END IF;
     PERFORM pg_advisory_xact_lock_shared(74122, p_company_id);
     locked_through := public.erp_management_locked_through(p_company_id);
     IF NOT erp_closed_period_guard_bypassed() THEN
       SELECT greatest(locked_through, max(period_end_date)) INTO locked_through
         FROM fiscal_period_closures WHERE company_id = p_company_id AND status = 'CLOSED';
     END IF;
     IF locked_through IS NOT NULL THEN
       RAISE EXCEPTION USING
         ERRCODE = 'EPL01',
         MESSAGE = format(
           'ACCOUNTING_PERIOD_CLOSED: the books are closed through %s, so an opening balance cannot be created, changed or deleted',
           locked_through
         ),
         HINT = 'Post an adjusting journal dated after the closed period, or reopen the period.';
     END IF;
   END $function$;

CREATE OR REPLACE FUNCTION public.erp_vouchers_closed_period_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
   DECLARE
     financial_change boolean := true;
   BEGIN
     IF TG_OP = 'UPDATE' THEN
       financial_change :=
         (NEW.company_id, NEW.voucher_type, NEW.voucher_date, NEW.effective_date, NEW.total_amount,
          NEW.currency, NEW.exchange_rate, NEW.optional, NEW.deleted_at, NEW.location_id, NEW.is_credit_sale, NEW.reversal_of_voucher_id, NEW.source_module)
         IS DISTINCT FROM
         (OLD.company_id, OLD.voucher_type, OLD.voucher_date, OLD.effective_date, OLD.total_amount,
          OLD.currency, OLD.exchange_rate, OLD.optional, OLD.deleted_at, OLD.location_id, OLD.is_credit_sale, OLD.reversal_of_voucher_id, OLD.source_module);
     END IF;

     IF NOT financial_change THEN
       RETURN NEW;
     END IF;

     IF TG_OP IN ('UPDATE', 'DELETE') THEN
       PERFORM erp_assert_accounting_date_open(OLD.company_id, OLD.voucher_date);
       PERFORM erp_assert_accounting_date_open(OLD.company_id, OLD.effective_date);
     END IF;
     IF TG_OP IN ('INSERT', 'UPDATE') THEN
       PERFORM erp_assert_accounting_date_open(NEW.company_id, NEW.voucher_date);
       PERFORM erp_assert_accounting_date_open(NEW.company_id, NEW.effective_date);
     END IF;

     IF TG_OP = 'DELETE' THEN
       RETURN OLD;
     END IF;
     RETURN NEW;
   END
   $function$;

CREATE OR REPLACE FUNCTION public.erp_assert_management_document_row(document_table text, row_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  owner_id integer;
  voucher_ref integer;
  doc_date date;
  effective_date date;
BEGIN
  IF document_table IN ('sales_items','credit_note_items','stock_adjustment_vouchers','stock_transfer_vouchers','erp_supplier_return_lines') THEN
    voucher_ref := (row_data->>'voucher_id')::integer;
  ELSIF document_table='stock_adjustment_items' THEN
    SELECT voucher_id INTO voucher_ref FROM public.stock_adjustment_vouchers WHERE id=(row_data->>'adjustment_id')::integer;
  ELSIF document_table='stock_transfer_items' THEN
    SELECT voucher_id INTO voucher_ref FROM public.stock_transfer_vouchers WHERE id=(row_data->>'transfer_id')::integer;
  ELSIF document_table IN ('purchase_orders','po_line_items') THEN
    IF document_table='purchase_orders' THEN
      voucher_ref := (row_data->>'voucher_id')::integer;
      SELECT company_id,import_date INTO owner_id,doc_date FROM public.containers WHERE id=(row_data->>'container_id')::integer;
    ELSE
      SELECT p.voucher_id,c.company_id,c.import_date INTO voucher_ref,owner_id,doc_date
        FROM public.purchase_orders p LEFT JOIN public.containers c ON c.id=p.container_id
        WHERE p.id=(row_data->>'po_id')::integer;
    END IF;
  ELSIF document_table='container_charges' THEN
    SELECT company_id,import_date INTO owner_id,doc_date FROM public.containers WHERE id=(row_data->>'container_id')::integer;
  ELSIF document_table='container_offloads' THEN
    SELECT company_id,COALESCE(offload_date,(row_data->>'offloaded_at')::date) INTO owner_id,doc_date
      FROM public.containers WHERE id=(row_data->>'container_id')::integer;
  ELSIF document_table='container_offload_items' THEN
    SELECT c.company_id,COALESCE(c.offload_date,o.offloaded_at::date) INTO owner_id,doc_date
      FROM public.container_offloads o JOIN public.containers c ON c.id=o.container_id
      WHERE o.id=(row_data->>'offload_id')::integer;
  ELSIF document_table='erp_payroll_run_items' THEN
    SELECT company_id,date INTO owner_id,doc_date FROM public.erp_payroll_runs WHERE id=(row_data->>'run_id')::integer;
  ELSIF document_table='salary_advance_deductions' THEN
    SELECT company_id INTO owner_id FROM public.salary_advances WHERE id=(row_data->>'salary_advance_id')::integer;
    doc_date := (row_data->>'created_at')::date;
  ELSIF document_table='erp_payroll_runs' THEN
    owner_id := (row_data->>'company_id')::integer; doc_date := (row_data->>'date')::date;
  ELSIF document_table IN ('salary_advances','employee_advances') THEN
    owner_id := (row_data->>'company_id')::integer; doc_date := (row_data->>'advance_date')::date;
  ELSIF document_table='inventory_value_movements' THEN
    owner_id := (row_data->>'company_id')::integer; doc_date := (row_data->>'movement_date')::date;
  ELSIF document_table='intercompany_destination_receipts' THEN
    owner_id := (row_data->>'destination_company_id')::integer; doc_date := (row_data->>'posting_date')::date;
  ELSIF document_table='intercompany_trade_revisions' THEN
    owner_id := (row_data->>'initiating_company_id')::integer; doc_date := (row_data->>'posting_date')::date;
  ELSE
    RAISE EXCEPTION 'Unknown management-period source %',document_table;
  END IF;
  PERFORM public.erp_assert_management_date_open(owner_id,doc_date);
  IF voucher_ref IS NOT NULL THEN
    SELECT company_id,voucher_date,v.effective_date INTO owner_id,doc_date,effective_date
      FROM public.vouchers v WHERE v.id=voucher_ref;
    PERFORM public.erp_assert_management_date_open(owner_id,doc_date);
    PERFORM public.erp_assert_management_date_open(owner_id,effective_date);
  END IF;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_document_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- A repayment changes current remaining_balance, not the original dated
  -- advance. Dated deductions and posted payment vouchers have their own guard.
  IF TG_OP='UPDATE' AND TG_TABLE_NAME IN ('salary_advances','employee_advances') AND
     (to_jsonb(OLD)-ARRAY['remaining_balance','fully_paid','notes']) =
     (to_jsonb(NEW)-ARRAY['remaining_balance','fully_paid','notes']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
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

CREATE OR REPLACE FUNCTION public.erp_management_container_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP='INSERT' THEN
    PERFORM public.erp_assert_management_date_open(NEW.company_id,NEW.import_date);
    PERFORM public.erp_assert_management_date_open(NEW.company_id,NEW.offload_date);
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    PERFORM public.erp_assert_management_date_open(OLD.company_id,OLD.import_date);
    PERFORM public.erp_assert_management_date_open(OLD.company_id,OLD.offload_date);
    RETURN OLD;
  END IF;
  IF (NEW.company_id,NEW.supplier_id,NEW.import_date,NEW.items_total,NEW.charges_total,NEW.grand_total,NEW.deleted_at)
      IS DISTINCT FROM (OLD.company_id,OLD.supplier_id,OLD.import_date,OLD.items_total,OLD.charges_total,OLD.grand_total,OLD.deleted_at) THEN
    PERFORM public.erp_assert_management_date_open(OLD.company_id,OLD.import_date);
    PERFORM public.erp_assert_management_date_open(NEW.company_id,NEW.import_date);
  END IF;
  IF (NEW.status,NEW.offload_date) IS DISTINCT FROM (OLD.status,OLD.offload_date) THEN
    -- An ordinary later receipt may move an unchanged OTW value to stock.
    -- Cancel/void/reprice or change a historical receipt only in a dated workflow.
    IF OLD.status='OTW' AND NEW.status='OFFLOADED' AND OLD.offload_date IS NULL AND NEW.offload_date IS NOT NULL THEN
      PERFORM public.erp_assert_management_date_open(NEW.company_id,NEW.offload_date);
    ELSE
      PERFORM public.erp_assert_management_date_open(OLD.company_id,COALESCE(OLD.offload_date,OLD.import_date));
      PERFORM public.erp_assert_management_date_open(NEW.company_id,COALESCE(NEW.offload_date,NEW.import_date));
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER erp_management_period_events_append_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_management_period_events FOR EACH ROW EXECUTE FUNCTION erp_management_period_event_guard();
CREATE TRIGGER erp_management_period_events_no_truncate BEFORE TRUNCATE ON public.erp_management_period_events FOR EACH STATEMENT EXECUTE FUNCTION erp_management_period_event_guard();
CREATE TRIGGER sales_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.sales_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER credit_note_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.credit_note_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER stock_adjustment_vouchers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.stock_adjustment_vouchers FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER stock_adjustment_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.stock_adjustment_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER stock_transfer_vouchers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.stock_transfer_vouchers FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER stock_transfer_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.stock_transfer_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER purchase_orders_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER po_line_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.po_line_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER container_charges_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.container_charges FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER container_offloads_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.container_offloads FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER container_offload_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.container_offload_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER inventory_value_movements_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.inventory_value_movements FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER erp_payroll_runs_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_payroll_runs FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER erp_payroll_run_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_payroll_run_items FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER salary_advances_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.salary_advances FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER salary_advance_deductions_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.salary_advance_deductions FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER employee_advances_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.employee_advances FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER erp_supplier_return_lines_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_supplier_return_lines FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER intercompany_destination_receipts_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_destination_receipts FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER intercompany_trade_revisions_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_trade_revisions FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard();
CREATE TRIGGER containers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.containers FOR EACH ROW EXECUTE FUNCTION erp_management_container_guard();
