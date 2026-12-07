-- Phase 5: inert, default-off purchasing enrollment and immutable provenance.
-- No data migration, topology update, account creation or activation in DDL.
CREATE TABLE public.properties_purchasing_enrollments (
  erp_company_id integer PRIMARY KEY REFERENCES public.companies(id) ON DELETE RESTRICT,
  properties_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  former_parent_company_id integer REFERENCES public.companies(id) ON DELETE RESTRICT,
  relationship_id integer NOT NULL UNIQUE REFERENCES public.intercompany_relationship_policies(id) ON DELETE RESTRICT,
  former_child_credit_account_id integer REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  former_parent_receivable_account_id integer REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  new_child_credit_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  new_parent_receivable_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  cutover_digest varchar(64) NOT NULL CHECK (cutover_digest ~ '^[0-9a-f]{64}$'),
  effective_date date NOT NULL,
  activated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (erp_company_id<>properties_company_id),
  CHECK ((former_child_credit_account_id IS NULL)=(former_parent_receivable_account_id IS NULL)),
  CHECK (former_child_credit_account_id IS NULL OR former_parent_company_id IS NOT NULL)
);
CREATE TABLE public.properties_cutover_po_history (
  po_id integer PRIMARY KEY REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  original_po_number text NOT NULL,
  original_purchase_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  original_parent_company_id integer REFERENCES public.companies(id) ON DELETE RESTRICT,
  original_parent_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('recorded','held-no-current-parent-lookup')),
  cutover_digest varchar(64) NOT NULL CHECK(cutover_digest ~ '^[0-9a-f]{64}$'),
  CHECK ((original_parent_company_id IS NULL)=(original_parent_voucher_id IS NULL))
);
CREATE TABLE public.properties_cutover_voucher_history (
  voucher_id integer PRIMARY KEY REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  cutover_digest varchar(64) NOT NULL CHECK(cutover_digest ~ '^[0-9a-f]{64}$')
);

-- Metadata is read by tenant-scoped guards; no mutable public API writes it.
-- Entries contain only IDs, provenance status and digests, not statement data.
CREATE FUNCTION public.properties_cutover_immutable_history()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  RAISE EXCEPTION 'Properties cutover enrollment and provenance are immutable; use coordinated audited recovery';
END $guard$;
CREATE TRIGGER properties_enrollment_immutable BEFORE UPDATE OR DELETE ON public.properties_purchasing_enrollments
FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();
CREATE TRIGGER properties_po_history_immutable BEFORE UPDATE OR DELETE ON public.properties_cutover_po_history
FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();
CREATE TRIGGER properties_voucher_history_immutable BEFORE UPDATE OR DELETE ON public.properties_cutover_voucher_history
FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();

CREATE FUNCTION public.properties_validate_enrollment()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=NEW.erp_company_id
      AND c.active AND c.company_type='erp' AND c.base_currency='USD'
      AND c.parent_company_id=NEW.properties_company_id)
     OR NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=NEW.properties_company_id
      AND c.active AND c.company_type='properties' AND c.base_currency='USD' AND c.parent_company_id IS NULL)
     OR NOT EXISTS(SELECT 1 FROM public.system_settings s WHERE s.key='parentCompanyId' AND s.value=NEW.properties_company_id::text)
     OR NOT EXISTS(SELECT 1 FROM public.intercompany_relationship_policies p WHERE p.id=NEW.relationship_id AND p.trade_enabled
       AND p.relationship_type='container_trade' AND p.source_company_id=NEW.properties_company_id
       AND p.destination_company_id=NEW.erp_company_id AND p.base_currency='USD')
     OR NOT EXISTS(SELECT 1 FROM public.company_settings s WHERE s.company_id=NEW.erp_company_id AND s.parent_credit_account_id=NEW.new_child_credit_account_id)
     OR NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.new_child_credit_account_id AND a.company_id=NEW.erp_company_id
       AND a.active AND a.deleted_at IS NULL AND a.account_type='Liability' AND COALESCE(a.opening_balance,0)=0)
     OR NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=NEW.new_parent_receivable_account_id AND a.company_id=NEW.properties_company_id
       AND a.active AND a.deleted_at IS NULL AND a.account_type='Asset' AND COALESCE(a.opening_balance,0)=0)
     OR EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments p WHERE p.properties_company_id<>NEW.properties_company_id) THEN
    RAISE EXCEPTION 'Properties enrollment requires a consistent reviewed parent and account pair';
  END IF;
  RETURN NEW;
END $guard$;
CREATE TRIGGER properties_enrollment_validate BEFORE INSERT ON public.properties_purchasing_enrollments
FOR EACH ROW EXECUTE FUNCTION public.properties_validate_enrollment();

-- After enrollment generic parent/settings edits cannot detach or misroute the
-- group. A separate approved recovery protocol is required to change it.
CREATE FUNCTION public.properties_guard_company_parent()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e
    WHERE (e.erp_company_id=OLD.id AND NEW.parent_company_id IS DISTINCT FROM e.properties_company_id)
       OR (e.properties_company_id=OLD.id AND NEW.parent_company_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Parent links belong to coordinated Properties purchasing cutover';
  END IF;
  RETURN NEW;
END $guard$;
CREATE TRIGGER properties_company_parent_guard BEFORE UPDATE OF parent_company_id ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_company_parent();
CREATE FUNCTION public.properties_guard_global_parent()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF OLD.key='parentCompanyId' AND EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments) THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot remove coordinated Properties parent'; END IF;
    IF NEW.key<>OLD.key OR EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e
        WHERE NEW.value IS DISTINCT FROM e.properties_company_id::text) THEN
      RAISE EXCEPTION 'Cannot repoint coordinated Properties parent';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_global_parent_guard BEFORE UPDATE OR DELETE ON public.system_settings
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_global_parent();
CREATE FUNCTION public.properties_guard_child_credit()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=OLD.company_id) THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot remove enrolled child settings'; END IF;
    IF NEW.company_id<>OLD.company_id OR EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e
      WHERE e.erp_company_id=OLD.company_id AND NEW.parent_credit_account_id IS DISTINCT FROM e.new_child_credit_account_id) THEN
      RAISE EXCEPTION 'Cannot repoint enrolled parent credit account';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_child_credit_guard BEFORE UPDATE OR DELETE ON public.company_settings
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_child_credit();

-- Archived PO rows can still reflect operational status (e.g. receipt);
-- changes to money, supplier, voucher identity and line history are held.
CREATE FUNCTION public.properties_guard_historical_po()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=OLD.id) THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Historical PO cannot be deleted'; END IF;
    IF (to_jsonb(OLD)-'status') IS DISTINCT FROM (to_jsonb(NEW)-'status') THEN
      RAISE EXCEPTION 'Historical PO financial edits require original-parent reconciliation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_historical_po_guard BEFORE UPDATE OR DELETE ON public.purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_po();
CREATE FUNCTION public.properties_guard_historical_line()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=OLD.po_id) THEN
    RAISE EXCEPTION 'Historical PO lines require original-parent reconciliation';
  END IF;
  IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=NEW.po_id) THEN
    RAISE EXCEPTION 'Cannot add or redirect a line into historical PO evidence';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_historical_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.po_line_items
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_line();
CREATE FUNCTION public.properties_guard_historical_voucher()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=OLD.id) THEN
    RAISE EXCEPTION 'Historical voucher belongs to its original posting company';
  END IF;
  IF TG_OP<>'DELETE' AND NEW.reversal_of_voucher_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=NEW.reversal_of_voucher_id) THEN
    RAISE EXCEPTION 'Historical voucher reversal requires reviewed original-company correction';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_historical_voucher_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_voucher();
CREATE FUNCTION public.properties_guard_historical_entry()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=OLD.voucher_id) THEN
    RAISE EXCEPTION 'Historical voucher entries are protected';
  END IF;
  IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=NEW.voucher_id) THEN
    RAISE EXCEPTION 'Cannot append or redirect entries into historical vouchers';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER properties_historical_entry_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_historical_entry();

-- Every new physical ERP container must use Properties, except the exact
-- durable verified Factory receipt reservation. Do not accept FD prefixes
-- alone. Existing tracking/status writes are unaffected.
CREATE FUNCTION public.properties_guard_new_container()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=NEW.company_id) THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.company_id=NEW.company_id THEN RETURN NEW; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.factory_dispatch_erp_po_receipts f WHERE f.erp_company_id=NEW.company_id
       AND f.container_number=NEW.container_number AND f.supplier_id=NEW.supplier_id
       AND f.status='PENDING_REVIEW' AND f.container_id IS NULL AND f.invoice_total=NEW.grand_total) THEN
    RAISE EXCEPTION 'External container purchases must originate in Properties (verified Factory receipt exception only)';
  END IF;
  RETURN NEW;
END $guard$;
CREATE TRIGGER properties_new_container_guard BEFORE INSERT OR UPDATE OF company_id ON public.containers
FOR EACH ROW EXECUTE FUNCTION public.properties_guard_new_container();

-- Destination POs are inserted BEFORE the trade link by the atomic importer.
-- Defer checking until the transaction has its complete canonical trade.
CREATE FUNCTION public.properties_guard_new_po()
RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE e RECORD;
BEGIN
  IF TG_OP='UPDATE' AND (OLD.company_id,OLD.container_id,OLD.supplier_id,OLD.po_number) IS NOT DISTINCT FROM (NEW.company_id,NEW.container_id,NEW.supplier_id,NEW.po_number) THEN RETURN NEW; END IF;
  SELECT * INTO e FROM public.properties_purchasing_enrollments WHERE erp_company_id=NEW.company_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.purchase_orders p
       JOIN public.containers c ON c.id=p.container_id
       JOIN public.intercompany_trades t ON t.destination_po_id=p.id AND t.physical_container_id=c.id
       JOIN public.intercompany_relationship_policies r ON r.id=t.relationship_id
       JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id AND bc.physical_container_id=c.id
       JOIN public.intercompany_import_batches b ON b.id=bc.batch_id
       WHERE p.id=NEW.id AND p.company_id=e.erp_company_id AND c.company_id=e.properties_company_id
         AND t.source_company_id=e.properties_company_id AND t.destination_company_id=e.erp_company_id
         AND t.relationship_id=e.relationship_id AND t.state='active' AND r.trade_enabled
         AND r.destination_supplier_id=p.supplier_id AND r.source_company_id=e.properties_company_id
         AND r.destination_company_id=e.erp_company_id AND b.source_company_id=e.properties_company_id
         AND b.origin_kind='excel') THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.purchase_orders p JOIN public.containers c ON c.id=p.container_id
       JOIN public.factory_dispatch_erp_po_receipts f ON f.erp_company_id=p.company_id AND f.container_number=c.container_number
         AND f.po_number=p.po_number AND f.supplier_id=p.supplier_id
       WHERE p.id=NEW.id AND p.company_id=e.erp_company_id AND c.company_id=e.erp_company_id
         AND c.supplier_id=p.supplier_id AND f.invoice_total=c.grand_total
         AND (f.status='PENDING_REVIEW' OR (f.status='IMPORTED' AND f.container_id=c.id))) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'New ERP container PO requires the enrolled Properties trade or exact Factory origin';
END $guard$;
CREATE CONSTRAINT TRIGGER properties_new_po_guard AFTER INSERT OR UPDATE
ON public.purchase_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.properties_guard_new_po();
