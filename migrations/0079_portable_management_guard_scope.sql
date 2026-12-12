-- PostgreSQL requires elevated parameter privileges to persist a custom
-- setting in a function's SET clause. Use only invoker rights and the
-- existing transaction-local company scope API. Preserve nested callers'
-- settings, including an already active maintenance scope. Errors propagate
-- and roll back scope changes along with the failing statement/subtransaction.
-- The two guards without table reads delegate to the scoped readers directly.
-- Replacing these functions also removes 0078's SET clauses on installations
-- that previously ran that migration as a privileged owner.

CREATE OR REPLACE FUNCTION public.erp_management_locked_through(p_company_id integer)
 RETURNS date
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  result date;
BEGIN
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  SELECT locked_through INTO result FROM public.erp_management_period_events
   WHERE company_id = p_company_id ORDER BY revision DESC LIMIT 1;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  RETURN result;
END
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

CREATE OR REPLACE FUNCTION public.erp_assert_accounting_date_open(p_company_id integer, p_date date)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  locked_through date;
BEGIN
  PERFORM public.erp_assert_management_date_open(p_company_id, p_date);
  IF p_company_id IS NULL OR p_date IS NULL OR erp_closed_period_guard_bypassed() THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock_shared(74122, p_company_id);

  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  SELECT max(period_end_date) INTO locked_through
    FROM public.fiscal_period_closures
   WHERE company_id = p_company_id
     AND status = 'CLOSED';
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);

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
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  parent record;
BEGIN
  IF p_voucher_id IS NULL THEN
    RETURN;
  END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  SELECT company_id, voucher_date, effective_date INTO parent FROM public.vouchers WHERE id = p_voucher_id;
  -- No visible parent: an insert fails its foreign key anyway, and a cascade
  -- from a voucher delete was already checked by the vouchers trigger.
  IF NOT FOUND THEN
    PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
    RETURN;
  END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  PERFORM public.erp_assert_accounting_date_open(parent.company_id, parent.voucher_date);
  PERFORM public.erp_assert_accounting_date_open(parent.company_id, parent.effective_date);
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_assert_opening_balance_open(p_company_id integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  locked_through date;
BEGIN
  IF p_company_id IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock_shared(74122, p_company_id);
  locked_through := public.erp_management_locked_through(p_company_id);
  IF NOT erp_closed_period_guard_bypassed() THEN
    PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
    SELECT greatest(locked_through, max(period_end_date)) INTO locked_through
      FROM public.fiscal_period_closures WHERE company_id = p_company_id AND status = 'CLOSED';
    PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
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
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_assert_management_document_row(document_table text, row_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  owner_id integer;
  voucher_ref integer;
  doc_date date;
  effective_date date;
BEGIN
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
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
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_any_locked_through()
 RETURNS date
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  result date;
BEGIN
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  SELECT max(public.erp_management_locked_through(c.id)) INTO result FROM public.companies c WHERE c.company_type='erp';
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_dated_row_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  company_cols text[] := string_to_array(TG_ARGV[0], ',');
  date_cols text[] := string_to_array(TG_ARGV[1], ',');
  ignored text[] := COALESCE(string_to_array(NULLIF(TG_ARGV[2], ''), ','), ARRAY[]::text[]);
  row_data jsonb;
  company_col text;
  date_col text;
  owner_id integer;
  doc_date date;
  any_lock date;
BEGIN
  IF TG_OP='UPDATE' AND (to_jsonb(OLD) - ignored) = (to_jsonb(NEW) - ignored) THEN RETURN NEW; END IF;
  FOREACH row_data IN ARRAY ARRAY[
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('UPDATE','INSERT') THEN to_jsonb(NEW) END
  ] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    FOREACH date_col IN ARRAY date_cols LOOP
      doc_date := (row_data->>date_col)::date;
      IF doc_date IS NULL THEN CONTINUE; END IF;
      FOREACH company_col IN ARRAY company_cols LOOP
        owner_id := (row_data->>company_col)::integer;
        IF owner_id IS NOT NULL THEN
          PERFORM public.erp_assert_management_date_open(owner_id, doc_date);
        ELSE
          any_lock := public.erp_management_any_locked_through();
          IF any_lock IS NOT NULL AND doc_date <= any_lock THEN
            RAISE EXCEPTION USING ERRCODE='EPL01',
              MESSAGE=format('ACCOUNTING_PERIOD_CLOSED: a shared %s row dated %s is inside a locked management period', TG_TABLE_NAME, doc_date),
              HINT='Record a new dated row in the current open period.';
          END IF;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_parent_dated_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  row_data jsonb;
  owner_id integer;
  doc_date date;
  eff date;
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  FOREACH row_data IN ARRAY ARRAY[
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('UPDATE','INSERT') THEN to_jsonb(NEW) END
  ] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    IF TG_TABLE_NAME='intercompany_destination_receipt_items' THEN
      SELECT destination_company_id, posting_date INTO owner_id, doc_date
        FROM public.intercompany_destination_receipts WHERE id=(row_data->>'receipt_id')::bigint;
      PERFORM public.erp_assert_management_date_open(owner_id, doc_date);
    ELSIF TG_TABLE_NAME='intercompany_receipt_local_charge_vouchers' THEN
      SELECT company_id, voucher_date, effective_date INTO owner_id, doc_date, eff
        FROM public.vouchers WHERE id=(row_data->>'voucher_id')::integer;
      PERFORM public.erp_assert_management_date_open(owner_id, doc_date);
      PERFORM public.erp_assert_management_date_open(owner_id, eff);
    ELSE
      RAISE EXCEPTION 'Unknown management-period child source %', TG_TABLE_NAME;
    END IF;
  END LOOP;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_source_revision_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  last_revision integer;
BEGIN
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Management source corrections are append-only'; END IF;
  IF NEW.source_kind NOT IN ('payroll','container-charge','container-line') OR NEW.source_id<=0 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' OR jsonb_typeof(NEW.payload)<>'object' THEN
    RAISE EXCEPTION 'Invalid management source correction';
  END IF;
  IF NEW.correction_voucher_id IS NULL AND NOT (NEW.source_kind='payroll' AND NEW.payload->>'settlement'='net-zero') THEN
    RAISE EXCEPTION 'Only a reviewed net-zero payroll revision may be recorded without a correction voucher';
  END IF;
  PERFORM pg_advisory_xact_lock_shared(74122,NEW.company_id);
  PERFORM public.erp_assert_accounting_date_open(NEW.company_id,NEW.posting_date);
  PERFORM pg_advisory_xact_lock(hashtext('management-source:'||NEW.company_id||':'||NEW.source_kind||':'||NEW.source_id));
  SELECT COALESCE(max(revision),0) INTO last_revision FROM public.erp_management_source_revisions
    WHERE company_id=NEW.company_id AND source_kind=NEW.source_kind AND source_id=NEW.source_id;
  IF NEW.revision<>last_revision+1 THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Stale management source correction'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id=NEW.original_voucher_id AND v.company_id=NEW.company_id AND v.deleted_at IS NULL AND NOT v.optional)
     OR (NEW.correction_voucher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id=NEW.correction_voucher_id AND v.company_id=NEW.company_id AND v.source_module='ERP_MANAGEMENT_SOURCE_CORRECTION'
        AND v.voucher_date=NEW.posting_date AND COALESCE(v.effective_date,v.voucher_date)=NEW.posting_date AND v.deleted_at IS NULL AND NOT v.optional)) THEN
    RAISE EXCEPTION 'Missing owned correction voucher evidence';
  END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_source_document_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  old_row jsonb;
  new_row jsonb;
  row_data jsonb;
  ref integer;
  kind text;
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  IF TG_OP<>'INSERT' THEN old_row:=to_jsonb(OLD); END IF;
  IF TG_OP<>'DELETE' THEN new_row:=to_jsonb(NEW); END IF;
  FOREACH row_data IN ARRAY ARRAY[old_row,new_row] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    IF TG_TABLE_NAME IN ('erp_payroll_runs','erp_payroll_run_items') THEN
      kind:='payroll';
      ref:=CASE WHEN TG_TABLE_NAME='erp_payroll_runs' THEN (row_data->>'id')::int ELSE (row_data->>'run_id')::int END;
      IF EXISTS(SELECT 1 FROM public.erp_management_source_revisions r WHERE r.source_kind=kind AND r.source_id=ref) THEN
        RAISE EXCEPTION 'Corrected payroll history is immutable; use the linked correction workflow';
      END IF;
    ELSIF TG_TABLE_NAME IN ('container_offloads','container_offload_items') THEN
      ref:=CASE WHEN TG_TABLE_NAME='container_offloads' THEN (row_data->>'id')::int ELSE (row_data->>'offload_id')::int END;
      IF EXISTS(SELECT 1 FROM public.erp_management_source_revisions r WHERE r.source_kind IN ('container-charge','container-line')
          AND (r.payload->>'offloadId'=ref::text OR r.payload->'offloadIds' @> to_jsonb(ref))) THEN
        RAISE EXCEPTION 'Corrected offload history is immutable; use the linked correction workflow';
      END IF;
    ELSIF TG_TABLE_NAME IN ('purchase_orders','po_line_items') THEN
      ref:=CASE WHEN TG_TABLE_NAME='purchase_orders' THEN (row_data->>'id')::int ELSE (row_data->>'po_id')::int END;
      IF EXISTS(SELECT 1 FROM public.erp_management_source_revisions r WHERE r.source_kind='container-line' AND r.payload->>'poId'=ref::text) THEN
        RAISE EXCEPTION 'Corrected purchase order history is immutable; use the linked correction workflow';
      END IF;
    ELSIF TG_TABLE_NAME='inventory_value_movements' THEN
      IF row_data->>'source_type' IN ('management-container-cost','management-container-line') AND EXISTS(
        SELECT 1 FROM public.erp_management_source_revisions r WHERE r.company_id=(row_data->>'company_id')::int
          AND r.source_kind IN ('container-charge','container-line') AND r.source_id::text||':'||r.revision::text=row_data->>'source_id'
      ) THEN RAISE EXCEPTION 'Posted cost correction stock evidence is immutable'; END IF;
    END IF;
  END LOOP;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.salary_advance_deduction_source_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
  ded record;
  item record;
  linked numeric;
BEGIN
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Deduction source evidence is append-only'; END IF;
  IF TG_OP='DELETE' THEN
    -- Only the cascade of an open-period deduction removal (e.g. undo of a
    -- paid run in an open period) may remove evidence with its deduction.
    IF EXISTS (SELECT 1 FROM public.salary_advance_deductions WHERE id=OLD.deduction_id) THEN
      RAISE EXCEPTION 'Deduction source evidence is append-only';
    END IF;
    PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Deduction source evidence is append-only'; END IF;
  SELECT d.id, d.deduction_amount, a.company_id, a.employee_id INTO ded
    FROM public.salary_advance_deductions d JOIN public.salary_advances a ON a.id=d.salary_advance_id
   WHERE d.id=NEW.deduction_id;
  IF NOT FOUND OR ded.company_id<>NEW.company_id OR ded.employee_id<>NEW.employee_id THEN
    RAISE EXCEPTION 'Deduction source must belong to the advance company and employee';
  END IF;
  IF NEW.payroll_run_id IS NOT NULL THEN
    SELECT i.id, i.employee_id, i.deduction, r.company_id, r.status INTO item
      FROM public.erp_payroll_run_items i JOIN public.erp_payroll_runs r ON r.id=i.run_id
     WHERE i.id=NEW.payroll_run_item_id AND r.id=NEW.payroll_run_id;
    IF NOT FOUND OR item.company_id<>NEW.company_id OR item.employee_id<>NEW.employee_id OR item.status<>'PAID' THEN
      RAISE EXCEPTION 'Deduction source must be a paid payroll item of the same employee';
    END IF;
    IF NEW.source_kind='payroll' THEN
      PERFORM pg_advisory_xact_lock(hashtext('advance-deduction-source:'||NEW.payroll_run_item_id));
      SELECT COALESCE(sum(d.deduction_amount),0) INTO linked
        FROM public.salary_advance_deduction_sources s JOIN public.salary_advance_deductions d ON d.id=s.deduction_id
       WHERE s.payroll_run_item_id=NEW.payroll_run_item_id AND s.source_kind='payroll';
      IF ded.deduction_amount <= 0 OR linked + ded.deduction_amount > COALESCE(item.deduction,0) THEN
        RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Linked payroll deductions would exceed the payroll item deduction';
      END IF;
    END IF;
  ELSIF NEW.source_kind='manual' AND ded.deduction_amount <= 0 THEN
    RAISE EXCEPTION 'A manual deduction must be positive';
  END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.salary_advance_correction_deduction_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  previous_scope text := coalesce(pg_catalog.current_setting('app.company_scope_maintenance', true), '');
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', 'on', true);
  IF EXISTS (SELECT 1 FROM public.salary_advance_deduction_sources s WHERE s.deduction_id=OLD.id AND s.source_kind='correction') THEN
    RAISE EXCEPTION 'A payroll deduction correction is immutable';
  END IF;
  PERFORM pg_catalog.set_config('app.company_scope_maintenance', previous_scope, true);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
