-- Phase 5: exact, typed reporting pair registry. Empty until the coordinated
-- enrollment transaction. No accounting postings or opening adjustments.
CREATE TABLE public.properties_cutover_reporting_pairs (
 id serial PRIMARY KEY,
 erp_company_id integer NOT NULL REFERENCES public.properties_purchasing_enrollments(erp_company_id) ON DELETE RESTRICT,
 pair_kind text NOT NULL CHECK(pair_kind IN('legacy-credit','new-credit','migration-clearing','resale')),
 left_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 left_ledger_account_id integer NOT NULL UNIQUE REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 right_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 right_ledger_account_id integer UNIQUE REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 right_supplier_id integer UNIQUE REFERENCES public.suppliers(id) ON DELETE RESTRICT,
 cutover_digest varchar(64) NOT NULL CHECK(cutover_digest ~ '^[0-9a-f]{64}$'),
 effective_date date NOT NULL,
 UNIQUE(erp_company_id,pair_kind),
 CHECK(left_company_id<>right_company_id),
 CHECK((pair_kind='resale' AND right_supplier_id IS NOT NULL AND right_ledger_account_id IS NULL)
    OR (pair_kind<>'resale' AND right_ledger_account_id IS NOT NULL AND right_supplier_id IS NULL))
);
CREATE INDEX properties_reporting_pair_left_company_idx ON public.properties_cutover_reporting_pairs(left_company_id);
CREATE INDEX properties_reporting_pair_right_company_idx ON public.properties_cutover_reporting_pairs(right_company_id);
ALTER TABLE public.properties_cutover_reporting_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties_cutover_reporting_pairs FORCE ROW LEVEL SECURITY;
CREATE POLICY properties_reporting_pair_scope ON public.properties_cutover_reporting_pairs
 USING (public.erp_company_scope_matches(left_company_id) OR public.erp_company_scope_matches(right_company_id))
 WITH CHECK (public.erp_company_scope_matches(left_company_id) AND public.erp_company_scope_matches(right_company_id));
CREATE TRIGGER properties_reporting_pair_immutable BEFORE UPDATE OR DELETE ON public.properties_cutover_reporting_pairs
 FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();

CREATE FUNCTION public.properties_validate_reporting_pair() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE enrollment RECORD; p RECORD;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('properties-parent-cutover'));
 SELECT * INTO enrollment FROM public.properties_purchasing_enrollments WHERE erp_company_id=NEW.erp_company_id;
 IF NOT FOUND OR enrollment.cutover_digest<>NEW.cutover_digest OR enrollment.effective_date<>NEW.effective_date
 OR NEW.right_company_id<>enrollment.erp_company_id THEN RAISE EXCEPTION 'Reporting pair does not match enrolled cutover'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.left_ledger_account_id AND a.company_id=NEW.left_company_id AND a.deleted_at IS NULL AND a.active)
 OR (NEW.right_ledger_account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.right_ledger_account_id AND a.company_id=NEW.right_company_id AND a.deleted_at IS NULL AND a.active))
 OR (NEW.right_supplier_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.suppliers s WHERE s.id=NEW.right_supplier_id AND s.company_id=NEW.right_company_id AND s.deleted_at IS NULL AND s.active))
 OR EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs x WHERE
      NEW.left_ledger_account_id IN(x.left_ledger_account_id,x.right_ledger_account_id)
      OR NEW.right_ledger_account_id IN(x.left_ledger_account_id,x.right_ledger_account_id))
 THEN RAISE EXCEPTION 'Reporting pair account is foreign, inactive or already assigned'; END IF;
 IF NEW.pair_kind='legacy-credit' THEN
   IF NEW.left_company_id IS DISTINCT FROM enrollment.former_parent_company_id
   OR NEW.left_ledger_account_id IS DISTINCT FROM enrollment.former_parent_receivable_account_id
   OR NEW.right_ledger_account_id IS DISTINCT FROM enrollment.former_child_credit_account_id
   THEN RAISE EXCEPTION 'Reporting pair differs from reviewed former credit pair'; END IF;
 ELSE
   IF NEW.left_company_id<>enrollment.properties_company_id THEN RAISE EXCEPTION 'New reporting pair must use Properties'; END IF;
   IF NEW.pair_kind='new-credit' THEN
     IF NEW.left_ledger_account_id<>enrollment.new_parent_receivable_account_id OR NEW.right_ledger_account_id<>enrollment.new_child_credit_account_id
       THEN RAISE EXCEPTION 'Reporting pair differs from new parent credit pair'; END IF;
   ELSIF NEW.pair_kind='resale' THEN
     SELECT * INTO p FROM public.intercompany_relationship_policies WHERE id=enrollment.relationship_id;
     IF NOT FOUND OR p.source_receivable_account_id IS DISTINCT FROM NEW.left_ledger_account_id
       OR p.destination_supplier_id IS DISTINCT FROM NEW.right_supplier_id THEN RAISE EXCEPTION 'Reporting pair differs from verified resale supplier and receivable'; END IF;
   ELSIF NEW.pair_kind='migration-clearing' THEN
     IF NOT EXISTS(SELECT 1 FROM public.intercompany_account_links l WHERE l.active AND
       ((l.source_company_id=NEW.left_company_id AND l.source_ledger_account_id=NEW.left_ledger_account_id AND l.dest_company_id=NEW.right_company_id AND l.dest_ledger_account_id=NEW.right_ledger_account_id)
       OR(l.dest_company_id=NEW.left_company_id AND l.dest_ledger_account_id=NEW.left_ledger_account_id AND l.source_company_id=NEW.right_company_id AND l.source_ledger_account_id=NEW.right_ledger_account_id)))
       THEN RAISE EXCEPTION 'Migration clearing needs the explicit verified account link'; END IF;
   END IF;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER properties_reporting_pair_validate BEFORE INSERT ON public.properties_cutover_reporting_pairs
 FOR EACH ROW EXECUTE FUNCTION public.properties_validate_reporting_pair();

-- Once enrolled, accounting identity cannot be repointed through general
-- policy administration. A trade can be paused; that never opens a legacy path.
CREATE FUNCTION public.properties_guard_enrolled_trading_policy() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.relationship_id=OLD.id) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot delete enrolled Properties trading relationship'; END IF;
   IF (to_jsonb(OLD)-ARRAY['trade_enabled','version','updated_at']) IS DISTINCT FROM
      (to_jsonb(NEW)-ARRAY['trade_enabled','version','updated_at'])
   THEN RAISE EXCEPTION 'Enrolled Properties accounting identity requires coordinated reviewed recovery'; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_enrolled_trading_policy_guard BEFORE UPDATE OR DELETE ON public.intercompany_relationship_policies
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_enrolled_trading_policy();

CREATE FUNCTION public.properties_guard_reporting_ledger_master() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs x WHERE OLD.id IN(x.left_ledger_account_id,x.right_ledger_account_id)) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot delete an enrolled reporting account'; END IF;
   IF (NEW.company_id,NEW.code,NEW.account_type,NEW.parent_id,NEW.active,NEW.deleted_at) IS DISTINCT FROM
      (OLD.company_id,OLD.code,OLD.account_type,OLD.parent_id,OLD.active,OLD.deleted_at)
      THEN RAISE EXCEPTION 'Cannot redirect or disable a verified reporting account'; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_reporting_ledger_master_guard BEFORE UPDATE OR DELETE ON public.ledger_accounts
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_reporting_ledger_master();
CREATE FUNCTION public.properties_guard_reporting_supplier_master() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs x WHERE x.right_supplier_id=OLD.id) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot delete enrolled Properties partner supplier'; END IF;
   IF (NEW.company_id,NEW.code,NEW.legal_name,NEW.active,NEW.deleted_at) IS DISTINCT FROM
      (OLD.company_id,OLD.code,OLD.legal_name,OLD.active,OLD.deleted_at)
      THEN RAISE EXCEPTION 'Cannot redirect or disable verified Properties partner identity'; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_reporting_supplier_master_guard BEFORE UPDATE OR DELETE ON public.suppliers
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_reporting_supplier_master();
