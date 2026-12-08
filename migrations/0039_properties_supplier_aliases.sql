-- Draft Phase 3 supplier identity/protection. Empty until a reviewed transfer.
-- No production data update, supplier retirement, or account posting occurs.
CREATE TABLE public.properties_supplier_aliases (
 source_supplier_id integer PRIMARY KEY REFERENCES public.suppliers(id) ON DELETE RESTRICT,
 source_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 target_supplier_id integer NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
 properties_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 history_event_id integer NOT NULL UNIQUE REFERENCES public.intercompany_audit_events(id) ON DELETE RESTRICT,
 history_digest varchar(64) NOT NULL CHECK(history_digest ~ '^[0-9a-f]{64}$'),
 source_voucher_id integer UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 target_voucher_id integer UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 source_clearing_account_id integer REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 target_clearing_account_id integer REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 effective_date date NOT NULL,
 CHECK (source_company_id<>properties_company_id AND source_supplier_id<>target_supplier_id),
 CHECK ((source_voucher_id IS NULL AND target_voucher_id IS NULL AND source_clearing_account_id IS NULL AND target_clearing_account_id IS NULL)
     OR (source_voucher_id IS NOT NULL AND target_voucher_id IS NOT NULL AND source_clearing_account_id IS NOT NULL AND target_clearing_account_id IS NOT NULL))
);
CREATE INDEX properties_supplier_aliases_target_idx ON public.properties_supplier_aliases(properties_company_id,target_supplier_id);
CREATE TRIGGER properties_supplier_alias_immutable BEFORE UPDATE OR DELETE ON public.properties_supplier_aliases
FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();

CREATE FUNCTION public.properties_validate_supplier_alias()
RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE event_row RECORD; signed_amount numeric; magnitude numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.suppliers s WHERE s.id=NEW.source_supplier_id AND s.company_id=NEW.source_company_id AND s.deleted_at IS NULL)
    OR NOT EXISTS(SELECT 1 FROM public.suppliers s WHERE s.id=NEW.target_supplier_id AND s.company_id=NEW.properties_company_id AND s.active AND s.deleted_at IS NULL)
    OR NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=NEW.properties_company_id AND c.company_type='properties' AND c.active) THEN
   RAISE EXCEPTION 'Supplier alias owner mismatch';
 END IF;
 SELECT e.* INTO event_row FROM public.intercompany_audit_events e WHERE e.id=NEW.history_event_id;
 IF NOT FOUND OR event_row.event_type<>'properties-supplier-history-centralized'
    OR event_row.source_company_id<>NEW.properties_company_id
    OR event_row.event_key IS DISTINCT FROM 'properties-supplier-cutover:v1:'||NEW.source_supplier_id::text
    OR event_row.source_reference IS DISTINCT FROM NEW.target_supplier_id::text
    OR event_row.payload->>'historyDigest' IS DISTINCT FROM NEW.history_digest
    OR event_row.payload->>'sourceSupplierId' IS DISTINCT FROM NEW.source_supplier_id::text
    OR event_row.payload->>'targetSupplierId' IS DISTINCT FROM NEW.target_supplier_id::text
    OR event_row.payload->>'sourceVoucherId' IS DISTINCT FROM NEW.source_voucher_id::text
    OR event_row.payload->>'targetVoucherId' IS DISTINCT FROM NEW.target_voucher_id::text
    OR event_row.payload#>>'{history,cutoverDate}' IS DISTINCT FROM NEW.effective_date::text
    OR event_row.payload#>>'{history,sourceCompanyId}' IS DISTINCT FROM NEW.source_company_id::text
    OR event_row.payload#>>'{history,propertiesCompanyId}' IS DISTINCT FROM NEW.properties_company_id::text
    OR event_row.payload#>>'{history,originalClosing}' IS DISTINCT FROM event_row.payload->>'signedBalance' THEN
   RAISE EXCEPTION 'Supplier alias requires matching immutable original history';
 END IF;
 signed_amount := (event_row.payload->>'signedBalance')::numeric;
 IF signed_amount IS NULL OR signed_amount<>round(signed_amount,2) THEN RAISE EXCEPTION 'Invalid signed supplier bridge amount'; END IF;
 magnitude := abs(signed_amount);
 IF signed_amount=0 THEN
   IF NEW.source_voucher_id IS NOT NULL THEN RAISE EXCEPTION 'Zero supplier history cannot create a bridge voucher'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.source_voucher_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.intercompany_account_links l
    WHERE l.active AND ((l.source_company_id=NEW.source_company_id AND l.source_ledger_account_id=NEW.source_clearing_account_id
      AND l.dest_company_id=NEW.properties_company_id AND l.dest_ledger_account_id=NEW.target_clearing_account_id)
      OR (l.dest_company_id=NEW.source_company_id AND l.dest_ledger_account_id=NEW.source_clearing_account_id
      AND l.source_company_id=NEW.properties_company_id AND l.source_ledger_account_id=NEW.target_clearing_account_id))) THEN
   RAISE EXCEPTION 'Supplier alias requires explicit migration clearing pair';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.source_clearing_account_id AND a.company_id=NEW.source_company_id AND a.active AND a.deleted_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.target_clearing_account_id AND a.company_id=NEW.properties_company_id AND a.active AND a.deleted_at IS NULL) THEN
   RAISE EXCEPTION 'Supplier clearing account owner mismatch';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.vouchers v WHERE v.id=NEW.source_voucher_id AND v.company_id=NEW.source_company_id AND v.voucher_type='Journal'
       AND v.currency='USD' AND NOT v.optional AND v.deleted_at IS NULL AND v.reversal_of_voucher_id IS NULL AND v.total_amount=magnitude AND COALESCE(v.effective_date,v.voucher_date)=NEW.effective_date)
 OR NOT EXISTS(SELECT 1 FROM public.vouchers v WHERE v.id=NEW.target_voucher_id AND v.company_id=NEW.properties_company_id AND v.voucher_type='Journal'
       AND v.currency='USD' AND NOT v.optional AND v.deleted_at IS NULL AND v.reversal_of_voucher_id IS NULL AND v.total_amount=magnitude AND COALESCE(v.effective_date,v.voucher_date)=NEW.effective_date) THEN
   RAISE EXCEPTION 'Supplier bridge voucher owner, amount or date mismatch';
 END IF;
 IF EXISTS(SELECT 1 FROM public.vouchers r WHERE r.reversal_of_voucher_id IN(NEW.source_voucher_id,NEW.target_voucher_id) AND NOT r.optional AND r.deleted_at IS NULL)
 OR EXISTS(SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id IN(NEW.source_voucher_id,NEW.target_voucher_id)
      AND (e.company_id<>CASE WHEN e.voucher_id=NEW.source_voucher_id THEN NEW.source_company_id ELSE NEW.properties_company_id END
        OR e.fixed_asset_id IS NOT NULL OR e.employee_id IS NOT NULL OR e.customer_id IS NOT NULL OR e.factory_supplier_id IS NOT NULL
        OR (e.transaction_currency IS NOT NULL AND e.transaction_currency<>'USD')
        OR COALESCE(e.base_debit_amount,e.debit_amount,0)<>COALESCE(e.debit_amount,0)
        OR COALESCE(e.base_credit_amount,e.credit_amount,0)<>COALESCE(e.credit_amount,0))) THEN
   RAISE EXCEPTION 'Supplier bridge contains reversed, foreign or unsupported accounting evidence';
 END IF;
 IF signed_amount<0 THEN
   IF NOT public.ic_phase5_exact_cancel_journal(NEW.source_voucher_id,'supplier',NEW.source_supplier_id,'ledger',NEW.source_clearing_account_id,magnitude)
   OR NOT public.ic_phase5_exact_cancel_journal(NEW.target_voucher_id,'ledger',NEW.target_clearing_account_id,'supplier',NEW.target_supplier_id,magnitude) THEN
     RAISE EXCEPTION 'Supplier payable bridge legs mismatch';
   END IF;
 ELSE
   IF NOT public.ic_phase5_exact_cancel_journal(NEW.source_voucher_id,'ledger',NEW.source_clearing_account_id,'supplier',NEW.source_supplier_id,magnitude)
   OR NOT public.ic_phase5_exact_cancel_journal(NEW.target_voucher_id,'supplier',NEW.target_supplier_id,'ledger',NEW.target_clearing_account_id,magnitude) THEN
     RAISE EXCEPTION 'Supplier advance bridge legs mismatch';
   END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER properties_supplier_alias_validate BEFORE INSERT ON public.properties_supplier_aliases
FOR EACH ROW EXECUTE FUNCTION public.properties_validate_supplier_alias();

-- Activate the source alias fences only as part of the coordinated parent
-- enrollment. Phase 4 must still be able to redirect original OTW references.
CREATE FUNCTION public.properties_retired_supplier(sid integer)
RETURNS boolean LANGUAGE sql STABLE AS $guard$
 SELECT EXISTS(SELECT 1 FROM public.properties_supplier_aliases a JOIN public.properties_purchasing_enrollments e
   ON e.erp_company_id=a.source_company_id AND e.properties_company_id=a.properties_company_id WHERE a.source_supplier_id=sid)
$guard$;
CREATE FUNCTION public.properties_supplier_bridge_protected(vid integer)
RETURNS boolean LANGUAGE sql STABLE AS $guard$
 SELECT EXISTS(SELECT 1 FROM public.properties_supplier_aliases a JOIN public.properties_purchasing_enrollments e
   ON e.erp_company_id=a.source_company_id AND e.properties_company_id=a.properties_company_id
   WHERE vid IN(a.source_voucher_id,a.target_voucher_id))
$guard$;
CREATE FUNCTION public.properties_guard_supplier_alias_master()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF public.properties_retired_supplier(OLD.id) THEN
   RAISE EXCEPTION 'Centralized original supplier is historical only; use Properties identity';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_supplier_alias_master_guard BEFORE UPDATE OR DELETE ON public.suppliers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_supplier_alias_master();
CREATE FUNCTION public.properties_guard_supplier_alias_entries()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP<>'INSERT' THEN
   IF public.properties_retired_supplier(OLD.supplier_id) OR public.properties_supplier_bridge_protected(OLD.voucher_id) THEN
     RAISE EXCEPTION 'Original supplier history or migration bridge is protected';
   END IF;
 END IF;
 IF TG_OP<>'DELETE' THEN
   IF public.properties_retired_supplier(NEW.supplier_id) OR public.properties_supplier_bridge_protected(NEW.voucher_id) THEN
     RAISE EXCEPTION 'Use the Properties supplier; no new original-alias posting or bridge mutation';
   END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_supplier_alias_entry_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_supplier_alias_entries();
CREATE FUNCTION public.properties_guard_supplier_bridge_voucher()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP<>'INSERT' AND public.properties_supplier_bridge_protected(OLD.id) THEN
   RAISE EXCEPTION 'Migration bridge voucher is immutable after enrollment';
 END IF;
 IF TG_OP<>'DELETE' AND public.properties_supplier_bridge_protected(NEW.reversal_of_voucher_id) THEN
   RAISE EXCEPTION 'Migration bridge reversal requires coordinated recovery';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_supplier_bridge_voucher_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_supplier_bridge_voucher();
CREATE FUNCTION public.properties_guard_supplier_alias_purchase()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP='UPDATE' AND OLD.supplier_id IS NOT DISTINCT FROM NEW.supplier_id
    AND OLD.company_id IS NOT DISTINCT FROM NEW.company_id THEN RETURN NEW; END IF;
 IF public.properties_retired_supplier(NEW.supplier_id) THEN
   RAISE EXCEPTION 'New purchases must use the centralized Properties supplier';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER properties_supplier_alias_po_guard BEFORE INSERT OR UPDATE OF supplier_id,company_id ON public.purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_supplier_alias_purchase();
CREATE TRIGGER properties_supplier_alias_container_guard BEFORE INSERT OR UPDATE OF supplier_id,company_id ON public.containers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_supplier_alias_purchase();
