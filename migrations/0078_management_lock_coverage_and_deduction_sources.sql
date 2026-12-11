-- Management posting lock hardening and permanent payroll deduction evidence.
-- No company lock is activated and no accounting voucher, stock row or
-- balance is posted. The only data written is deterministic deduction-source
-- evidence for legacy rows whose payroll run is provable (see section 5).

-- 1. Lock reads must not depend on the caller's tenant scope. A writer scoped
--    to another company (or a cascaded/system write) must still see the lock,
--    otherwise row security silently returns "no lock". The functions only
--    read a date and restore the setting on exit.
ALTER FUNCTION public.erp_management_locked_through(integer) SET app.company_scope_maintenance = 'on';
ALTER FUNCTION public.erp_assert_management_date_open(integer, date) SET app.company_scope_maintenance = 'on';
ALTER FUNCTION public.erp_assert_accounting_date_open(integer, date) SET app.company_scope_maintenance = 'on';
ALTER FUNCTION public.erp_assert_voucher_open(integer) SET app.company_scope_maintenance = 'on';
ALTER FUNCTION public.erp_assert_opening_balance_open(integer) SET app.company_scope_maintenance = 'on';
ALTER FUNCTION public.erp_assert_management_document_row(text, jsonb) SET app.company_scope_maintenance = 'on';

-- The latest lock of any ERP company: used for rows without an owning company
-- (for example a global exchange rate that every company's history reads).
CREATE OR REPLACE FUNCTION public.erp_management_any_locked_through()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET app.company_scope_maintenance = 'on'
AS $function$
  SELECT max(public.erp_management_locked_through(c.id)) FROM public.companies c WHERE c.company_type='erp'
$function$;

-- 2. Generic dated-row guard. Arguments: company columns, date columns and
--    optional non-financial columns whose change alone is allowed.
CREATE OR REPLACE FUNCTION public.erp_management_dated_row_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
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

CREATE TRIGGER exchange_rates_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.exchange_rates
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','effective_date','');
CREATE TRIGGER employee_advance_repayments_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.employee_advance_repayments
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','repayment_date','notes');
CREATE TRIGGER employee_bonuses_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.employee_bonuses
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','bonus_date','notes');
CREATE TRIGGER erp_supplier_return_batches_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_supplier_return_batches
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','return_date','reason,file_name');
CREATE TRIGGER inter_company_transfers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.inter_company_transfers
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('from_company_id,to_company_id','transfer_date','description');
CREATE TRIGGER intercompany_container_payments_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_container_payments
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('source_company_id,destination_company_id','payment_date,reversal_date',
    'status,reversed_by,reversed_at,reversal_reason,reversal_key,reversal_fingerprint,source_reversal_voucher_id,destination_reversal_voucher_id');
CREATE TRIGGER intercompany_trade_cancellations_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_trade_cancellations
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('source_company_id,destination_company_id','posting_date','');
CREATE TRIGGER accounting_fx_realizations_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.accounting_fx_realizations
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','recognized_date','');
CREATE TRIGGER container_freight_payments_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.container_freight_payments
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','payment_date','notes,reference');
CREATE TRIGGER container_sales_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.container_sales
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','sale_date','notes,payment_status,paid_amount,updated_at');
CREATE TRIGGER fixed_assets_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.fixed_assets
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','purchase_date','name,code,category');
CREATE TRIGGER gl_inventory_cutovers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.gl_inventory_cutovers
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','effective_from','');
-- Applying a pending deduction to a current payroll run is a forward event;
-- the run itself is guarded. Amount, worker and dated rows are protected.
CREATE TRIGGER factory_worker_deductions_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.factory_worker_deductions
  FOR EACH ROW EXECUTE FUNCTION erp_management_dated_row_guard('company_id','deduction_date','applied,erp_payroll_run_id,payroll_id,reason');

-- Rows dated only through their parent receipt or voucher.
CREATE OR REPLACE FUNCTION public.erp_management_parent_dated_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
AS $function$
DECLARE
  row_data jsonb;
  owner_id integer;
  doc_date date;
  eff date;
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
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
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
CREATE TRIGGER intercompany_destination_receipt_items_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_destination_receipt_items
  FOR EACH ROW EXECUTE FUNCTION erp_management_parent_dated_guard();
CREATE TRIGGER intercompany_receipt_local_charge_vouchers_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON public.intercompany_receipt_local_charge_vouchers
  FOR EACH ROW EXECUTE FUNCTION erp_management_parent_dated_guard();

-- 3. Source corrections: new source kinds, net-zero payroll revisions without
--    a voucher, and FX evidence. Original/correction vouchers stay immutable.
ALTER TABLE public.erp_management_source_revisions ALTER COLUMN correction_voucher_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.erp_management_source_revision_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
AS $function$
DECLARE
  last_revision integer;
BEGIN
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
  IF NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id=NEW.original_voucher_id AND v.company_id=NEW.company_id AND v.deleted_at IS NULL AND NOT v.optional)
     OR (NEW.correction_voucher_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id=NEW.correction_voucher_id AND v.company_id=NEW.company_id AND v.source_module='ERP_MANAGEMENT_SOURCE_CORRECTION'
        AND v.voucher_date=NEW.posting_date AND COALESCE(v.effective_date,v.voucher_date)=NEW.posting_date AND v.deleted_at IS NULL AND NOT v.optional)) THEN
    RAISE EXCEPTION 'Missing owned correction voucher evidence';
  END IF;
  RETURN NEW;
END
$function$;

-- A corrected PO line's purchase order and lines become immutable evidence.
CREATE OR REPLACE FUNCTION public.erp_management_source_document_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
AS $function$
DECLARE
  old_row jsonb;
  new_row jsonb;
  row_data jsonb;
  ref integer;
  kind text;
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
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
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
CREATE TRIGGER purchase_orders_management_source_guard BEFORE INSERT OR DELETE OR UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION erp_management_source_document_guard();
CREATE TRIGGER po_line_items_management_source_guard BEFORE INSERT OR DELETE OR UPDATE ON public.po_line_items FOR EACH ROW EXECUTE FUNCTION erp_management_source_document_guard();

-- 4. Permanent link between each salary-advance deduction and its source:
--    a paid payroll run item, a manual deduction, or a dated correction.
CREATE TABLE public.salary_advance_deduction_sources (
  deduction_id integer PRIMARY KEY REFERENCES public.salary_advance_deductions(id) ON DELETE CASCADE,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  employee_id integer NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('payroll','manual','correction')),
  payroll_run_id integer REFERENCES public.erp_payroll_runs(id) ON DELETE RESTRICT,
  payroll_run_item_id integer REFERENCES public.erp_payroll_run_items(id) ON DELETE RESTRICT,
  correction_revision integer,
  corrects_deduction_id integer REFERENCES public.salary_advance_deductions(id) ON DELETE RESTRICT,
  evidence text NOT NULL CHECK (btrim(evidence) <> ''),
  linked_by text NOT NULL CHECK (btrim(linked_by) <> ''),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((payroll_run_id IS NULL) = (payroll_run_item_id IS NULL)),
  CHECK (source_kind <> 'payroll' OR payroll_run_id IS NOT NULL),
  CHECK (source_kind <> 'manual' OR (payroll_run_id IS NULL AND correction_revision IS NULL AND corrects_deduction_id IS NULL)),
  CHECK (source_kind <> 'correction' OR correction_revision IS NOT NULL OR corrects_deduction_id IS NOT NULL)
);
CREATE INDEX salary_advance_deduction_sources_corrects_idx ON public.salary_advance_deduction_sources (corrects_deduction_id) WHERE corrects_deduction_id IS NOT NULL;
CREATE INDEX salary_advance_deduction_sources_run_idx ON public.salary_advance_deduction_sources (company_id, payroll_run_id, employee_id);
ALTER TABLE public.salary_advance_deduction_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_advance_deduction_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY salary_advance_deduction_sources_company_scope_policy ON public.salary_advance_deduction_sources
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE OR REPLACE FUNCTION public.salary_advance_deduction_source_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
AS $function$
DECLARE
  ded record;
  item record;
  linked numeric;
BEGIN
  IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Deduction source evidence is append-only'; END IF;
  IF TG_OP='DELETE' THEN
    -- Only the cascade of an open-period deduction removal (e.g. undo of a
    -- paid run in an open period) may remove evidence with its deduction.
    IF EXISTS (SELECT 1 FROM public.salary_advance_deductions WHERE id=OLD.deduction_id) THEN
      RAISE EXCEPTION 'Deduction source evidence is append-only';
    END IF;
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
  RETURN NEW;
END
$function$;
CREATE TRIGGER salary_advance_deduction_sources_guard BEFORE INSERT OR DELETE OR UPDATE ON public.salary_advance_deduction_sources
  FOR EACH ROW EXECUTE FUNCTION salary_advance_deduction_source_guard();
CREATE TRIGGER salary_advance_deduction_sources_no_truncate BEFORE TRUNCATE ON public.salary_advance_deduction_sources
  FOR EACH STATEMENT EXECUTE FUNCTION salary_advance_deduction_source_guard();

-- Correction deduction rows are dated evidence: never edited or removed.
CREATE OR REPLACE FUNCTION public.salary_advance_correction_deduction_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET app.company_scope_maintenance = 'on'
AS $function$
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.salary_advance_deduction_sources s WHERE s.deduction_id=OLD.id AND s.source_kind='correction') THEN
    RAISE EXCEPTION 'A payroll deduction correction is immutable';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
CREATE TRIGGER salary_advance_deductions_correction_guard BEFORE DELETE OR UPDATE ON public.salary_advance_deductions
  FOR EACH ROW EXECUTE FUNCTION salary_advance_correction_deduction_guard();

-- 5. Deterministic legacy evidence only. A month's rows are linked to a run
--    only when exactly one paid run in that month withheld an advance
--    deduction from the employee and the month's unlinked rows equal that
--    run item's deduction exactly. Months without any such paid run are
--    manual deductions. Every other month stays unlinked for reviewed
--    allocation; nothing is guessed and no amount or balance changes.
WITH ded AS (
  SELECT d.id, d.payroll_month, d.deduction_amount, a.company_id, a.employee_id
  FROM public.salary_advance_deductions d JOIN public.salary_advances a ON a.id=d.salary_advance_id
  WHERE NOT EXISTS (SELECT 1 FROM public.salary_advance_deduction_sources s WHERE s.deduction_id=d.id)
), month_rows AS (
  SELECT company_id, employee_id, payroll_month, sum(deduction_amount) AS total, bool_and(deduction_amount>0) AS positive
  FROM ded GROUP BY company_id, employee_id, payroll_month
), runs AS (
  SELECT r.company_id, i.employee_id, left(r.date::text,7) AS payroll_month,
    count(*) AS run_count, min(r.id) AS run_id, min(i.id) AS item_id, sum(i.deduction) AS deduction
  FROM public.erp_payroll_runs r JOIN public.erp_payroll_run_items i ON i.run_id=r.id
  WHERE r.status='PAID' AND i.deduction>0
  GROUP BY r.company_id, i.employee_id, left(r.date::text,7)
)
INSERT INTO public.salary_advance_deduction_sources
  (deduction_id, company_id, employee_id, source_kind, payroll_run_id, payroll_run_item_id, evidence, linked_by)
SELECT ded.id, ded.company_id, ded.employee_id,
  CASE WHEN runs.run_id IS NULL THEN 'manual' ELSE 'payroll' END,
  runs.run_id, runs.item_id,
  CASE WHEN runs.run_id IS NULL THEN 'migration 0078: no paid payroll run withheld an advance deduction in '||ded.payroll_month
       ELSE 'migration 0078: the only paid payroll run withholding '||runs.deduction||' in '||ded.payroll_month||' equals the month''s recorded deductions' END,
  'migration:0078'
FROM ded
JOIN month_rows m ON m.company_id=ded.company_id AND m.employee_id=ded.employee_id AND m.payroll_month=ded.payroll_month
LEFT JOIN runs ON runs.company_id=ded.company_id AND runs.employee_id=ded.employee_id AND runs.payroll_month=ded.payroll_month
WHERE m.positive AND (runs.run_id IS NULL OR (runs.run_count=1 AND runs.deduction=m.total))
ORDER BY ded.id;
