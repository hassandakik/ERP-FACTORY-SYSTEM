-- Source-specific corrections retain the original payroll/offload and post only dated differences.
CREATE TABLE public.erp_management_source_revisions (
 company_id integer NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
 source_kind text NOT NULL,
 source_id integer NOT NULL,
 revision integer NOT NULL,
 original_voucher_id integer NOT NULL REFERENCES vouchers(id) ON DELETE RESTRICT,
 correction_voucher_id integer NOT NULL REFERENCES vouchers(id) ON DELETE RESTRICT,
 posting_date date NOT NULL,
 payload jsonb NOT NULL,
 actor_id text NOT NULL,
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (company_id, source_kind, source_id, revision),
 UNIQUE (correction_voucher_id)
);
ALTER TABLE public.erp_management_source_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_management_source_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_management_source_revisions_company_scope_policy ON public.erp_management_source_revisions
 USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE OR REPLACE FUNCTION public.erp_management_source_revision_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  last_revision integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Management source corrections are append-only'; END IF;
  IF NEW.source_kind NOT IN ('payroll','container-charge') OR NEW.source_id<=0 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' OR jsonb_typeof(NEW.payload)<>'object' THEN
    RAISE EXCEPTION 'Invalid management source correction';
  END IF;
  PERFORM pg_advisory_xact_lock_shared(74122,NEW.company_id);
  PERFORM public.erp_assert_accounting_date_open(NEW.company_id,NEW.posting_date);
  PERFORM pg_advisory_xact_lock(hashtext('management-source:'||NEW.company_id||':'||NEW.source_kind||':'||NEW.source_id));
  SELECT COALESCE(max(revision),0) INTO last_revision FROM public.erp_management_source_revisions
    WHERE company_id=NEW.company_id AND source_kind=NEW.source_kind AND source_id=NEW.source_id;
  IF NEW.revision<>last_revision+1 THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Stale management source correction'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id=NEW.original_voucher_id AND v.company_id=NEW.company_id AND v.deleted_at IS NULL AND NOT v.optional)
     OR NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.id=NEW.correction_voucher_id AND v.company_id=NEW.company_id AND v.source_module='ERP_MANAGEMENT_SOURCE_CORRECTION'
        AND v.voucher_date=NEW.posting_date AND COALESCE(v.effective_date,v.voucher_date)=NEW.posting_date AND v.deleted_at IS NULL AND NOT v.optional) THEN
    RAISE EXCEPTION 'Missing owned correction voucher evidence';
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.erp_management_source_voucher_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  voucher_ref integer;
BEGIN
  IF TG_TABLE_NAME='vouchers' THEN voucher_ref:=OLD.id; ELSE voucher_ref:=OLD.voucher_id; END IF;
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.erp_management_source_revisions r WHERE r.original_voucher_id=voucher_ref OR r.correction_voucher_id=voucher_ref) THEN
    RAISE EXCEPTION 'A management correction and its original voucher are immutable';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
CREATE TRIGGER erp_management_source_revisions_guard BEFORE INSERT OR DELETE OR UPDATE ON public.erp_management_source_revisions FOR EACH ROW EXECUTE FUNCTION erp_management_source_revision_guard();
CREATE TRIGGER erp_management_source_revisions_no_truncate BEFORE TRUNCATE ON public.erp_management_source_revisions FOR EACH STATEMENT EXECUTE FUNCTION erp_management_source_revision_guard();
CREATE TRIGGER vouchers_management_source_guard BEFORE DELETE OR UPDATE ON public.vouchers FOR EACH ROW EXECUTE FUNCTION erp_management_source_voucher_guard();
CREATE TRIGGER voucher_entries_management_source_guard BEFORE DELETE OR UPDATE ON public.voucher_entries FOR EACH ROW EXECUTE FUNCTION erp_management_source_voucher_guard();
