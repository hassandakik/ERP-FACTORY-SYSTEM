-- Phase 5: verified Factory exception permissions and local receiving fences.
-- Inert until enrollment; no existing balance, PO, receipt or company update.
CREATE FUNCTION public.properties_assert_factory_receipt_evidence(r public.factory_dispatch_erp_po_receipts, require_otw boolean)
RETURNS void LANGUAGE plpgsql AS $check$
DECLARE
 m jsonb := r.verified_import_manifest;
 p_id integer;
 v_id integer;
BEGIN
 IF m IS NULL OR m->>'version' IS DISTINCT FROM '1'
   OR jsonb_typeof(m->'lines') IS DISTINCT FROM 'array'
   OR jsonb_typeof(m->'charges') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Verified Factory import requires its immutable reconciliation manifest'; END IF;

 SELECT p.id,v.id INTO p_id,v_id
 FROM public.containers c
 JOIN public.purchase_orders p ON p.container_id=c.id AND p.company_id=c.company_id
 JOIN public.vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
 JOIN public.import_logs l ON l.id=r.import_log_id AND l.container_id=c.id
 JOIN public.suppliers s ON s.id=r.supplier_id AND s.company_id=r.erp_company_id
 WHERE c.id=r.container_id AND c.company_id=r.erp_company_id AND c.container_number=r.container_number
   AND c.supplier_id=r.supplier_id AND c.deleted_at IS NULL AND (NOT require_otw OR c.status='OTW')
   AND s.code=r.supplier_code AND s.active AND s.deleted_at IS NULL
   AND c.items_total=(m->>'goodsTotal')::numeric AND c.charges_total=(m->>'chargesTotal')::numeric
   AND c.grand_total=r.invoice_total AND r.invoice_total=(m->>'invoiceTotal')::numeric
   AND p.po_number=r.po_number AND p.supplier_id=r.supplier_id AND p.currency='USD'
   AND p.freight_paid_by='supplier' AND p.freight_parent_account_id IS NULL AND p.freight_own_account_id IS NULL
   AND p.items_total=c.items_total
   AND COALESCE(p.freight,0)=(m#>>'{charges,freight}')::numeric
   AND COALESCE(p.surcharge,0)=(m#>>'{charges,surcharge}')::numeric
   AND COALESCE(p.fumigation,0)=(m#>>'{charges,fumigation}')::numeric
   AND COALESCE(p.document_charges,0)=(m#>>'{charges,documentCharges}')::numeric
   AND COALESCE(p.discount,0)=(m#>>'{charges,discount}')::numeric AND COALESCE(p.other_charges,0)=0
   AND v.voucher_type='Purchase' AND v.currency='USD' AND NOT v.optional AND v.deleted_at IS NULL
   AND v.total_amount=r.invoice_total
   AND l.file_hash=r.file_hash AND l.file_name=r.file_name AND l.status='Success'
   AND l.row_count=jsonb_array_length(m->'lines')
   AND (SELECT count(*) FROM public.purchase_orders x WHERE x.container_id=c.id)=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified Factory completion requires the exact local container, PO, purchase voucher and import log'; END IF;

 IF jsonb_array_length(m->'lines')=0 OR EXISTS(
   WITH expected AS (
     SELECT "stockItemId" AS stock_id,quantity,rate,"lineTotal" AS total
     FROM jsonb_to_recordset(m->'lines') AS x("stockItemId" integer,quantity numeric,rate numeric,"lineTotal" numeric)
   ), actual AS (
     SELECT l.stock_item_id AS stock_id,l.quantity,l.rate,l.line_total AS total
     FROM public.po_line_items l
     JOIN public.stock_items s ON s.id=l.stock_item_id AND s.company_id=r.erp_company_id AND s.active AND s.deleted_at IS NULL
     WHERE l.po_id=p_id
   )
   (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual)
   UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)
 ) OR (SELECT count(*) FROM public.po_line_items WHERE po_id=p_id)<>jsonb_array_length(m->'lines')
 THEN RAISE EXCEPTION 'Verified Factory completion does not match the pinned ERP stock lines'; END IF;

 IF EXISTS(
   WITH expected AS (
     SELECT k AS charge_type,n AS amount FROM (VALUES
       ('Freight',(m#>>'{charges,freight}')::numeric),
       ('Surcharge',(m#>>'{charges,surcharge}')::numeric),
       ('Fumigation',(m#>>'{charges,fumigation}')::numeric),
       ('Document Charges',(m#>>'{charges,documentCharges}')::numeric),
       ('Discount',-(m#>>'{charges,discount}')::numeric)
     ) charges(k,n) WHERE n<>0
   ), actual AS (
     SELECT charge_type,amount FROM public.container_charges WHERE container_id=r.container_id
   )
   (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual)
   UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)
 ) THEN RAISE EXCEPTION 'Verified Factory completion does not match the exact invoice charges'; END IF;

 -- Supplier-paid Factory imports use periodic local Purchases / supplier
 -- payable, NOT the new Properties parent-credit account.
 IF (SELECT count(*) FROM public.voucher_entries WHERE voucher_id=v_id)<>2
 OR NOT EXISTS(
   SELECT 1 FROM public.voucher_entries e JOIN public.ledger_accounts a ON a.id=e.ledger_account_id
   WHERE e.voucher_id=v_id AND e.company_id=r.erp_company_id
     AND a.company_id=r.erp_company_id AND a.account_type='Expense' AND a.deleted_at IS NULL
     AND (a.name='Purchases' OR a.code='PURCHASES')
     AND e.supplier_id IS NULL AND e.debit_amount=r.invoice_total AND e.credit_amount=0
     AND COALESCE(e.base_debit_amount,e.debit_amount)=r.invoice_total AND COALESCE(e.base_credit_amount,e.credit_amount)=0
     AND COALESCE(e.transaction_currency,'USD')='USD'
     AND e.bank_account_id IS NULL AND e.customer_id IS NULL AND e.employee_id IS NULL AND e.fixed_asset_id IS NULL AND e.factory_supplier_id IS NULL
 )
 OR NOT EXISTS(
   SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id=v_id AND e.company_id=r.erp_company_id
     AND e.supplier_id=r.supplier_id AND e.ledger_account_id IS NULL
     AND e.debit_amount=0 AND e.credit_amount=r.invoice_total
     AND COALESCE(e.base_debit_amount,e.debit_amount)=0 AND COALESCE(e.base_credit_amount,e.credit_amount)=r.invoice_total
     AND COALESCE(e.transaction_currency,'USD')='USD'
     AND e.bank_account_id IS NULL AND e.customer_id IS NULL AND e.employee_id IS NULL AND e.fixed_asset_id IS NULL AND e.factory_supplier_id IS NULL
 )
 THEN RAISE EXCEPTION 'Verified Factory completion requires the exact local supplier payable, not a parent-credit posting'; END IF;
END $check$;

CREATE OR REPLACE FUNCTION public.properties_assert_factory_receipt_completion(r public.factory_dispatch_erp_po_receipts)
RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
 PERFORM public.properties_assert_factory_receipt_evidence(r,true);
END $fn$;

-- Apply the canonical active-company role precedence: a direct membership
-- wins over the Developer fallback. Do not infer authority from user IDs,
-- a browser session role, a receipt prefix, or membership in only one company.
CREATE FUNCTION public.properties_factory_import_privileged(actor text, target integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT COALESCE(
   (SELECT role IN ('Admin','Owner','Developer') FROM public.user_company_roles WHERE user_id=actor AND company_id=target),
   EXISTS(SELECT 1 FROM public.user_company_roles WHERE user_id=actor AND role='Developer')
 );
$fn$;
CREATE FUNCTION public.properties_guard_verified_factory_actor()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF NEW.verified_export_id IS NOT NULL AND (
   NOT public.properties_factory_import_privileged(NEW.created_by_user_id,NEW.erp_company_id)
   OR NOT public.properties_factory_import_privileged(NEW.created_by_user_id,NEW.factory_company_id)
 ) THEN RAISE EXCEPTION 'Verified Factory import requires privileged ERP and Factory roles'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER properties_factory_actor_guard BEFORE INSERT ON public.factory_dispatch_erp_po_receipts
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_verified_factory_actor();

-- Local ERP offloading remains available for a completed, exact Factory
-- exception. All archived/held local POs require explicit original-company
-- reconciliation; Properties-owned linked goods use the linked receipt path.
CREATE FUNCTION public.properties_local_receipt_hold_reason(owner_id integer, physical_id integer)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
 r public.factory_dispatch_erp_po_receipts%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=owner_id) THEN
   RETURN NULL;
 END IF;
 SELECT f.* INTO r FROM public.factory_dispatch_erp_po_receipts f
 JOIN public.containers c ON c.id=physical_id AND c.company_id=owner_id
   AND c.container_number=f.container_number
 WHERE f.erp_company_id=owner_id AND f.status='IMPORTED' AND f.container_id=physical_id
   AND f.verified_export_id IS NOT NULL AND f.verified_import_manifest IS NOT NULL;
 IF NOT FOUND THEN
   RETURN 'Local receipt is held after the Properties cutover. Use the linked Properties receiving workflow or reconcile the original Factory import first.';
 END IF;
 BEGIN
   PERFORM public.properties_assert_factory_receipt_evidence(r,false);
 EXCEPTION WHEN raise_exception THEN
   RETURN SQLERRM;
 END;
 RETURN NULL;
END $fn$;

CREATE FUNCTION public.properties_guard_local_receipt_state()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
 reason text;
 receipt_state text;
BEGIN
 IF TG_OP='INSERT' THEN
   IF EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=NEW.company_id)
      AND (NEW.status IS DISTINCT FROM 'OTW' OR NEW.offload_date IS NOT NULL) THEN
     RAISE EXCEPTION 'New verified Factory container must start OTW';
   END IF;
   RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=OLD.company_id) THEN
   RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 END IF;
 SELECT f.status INTO receipt_state FROM public.factory_dispatch_erp_po_receipts f
 WHERE f.erp_company_id=OLD.company_id AND f.container_number=OLD.container_number
   AND f.verified_export_id IS NOT NULL;
 IF receipt_state IS NOT NULL THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Verified Factory container requires audited reconciliation, not deletion'; END IF;
   IF (OLD.company_id,OLD.container_number,OLD.supplier_id,OLD.import_date,OLD.items_total,OLD.charges_total,OLD.grand_total,OLD.deleted_at)
      IS DISTINCT FROM
      (NEW.company_id,NEW.container_number,NEW.supplier_id,NEW.import_date,NEW.items_total,NEW.charges_total,NEW.grand_total,NEW.deleted_at)
   THEN RAISE EXCEPTION 'Verified Factory container invoice identity requires audited reconciliation'; END IF;
   IF receipt_state='PENDING_REVIEW' AND (OLD.status,OLD.offload_date) IS DISTINCT FROM (NEW.status,NEW.offload_date)
   THEN RAISE EXCEPTION 'Pending Factory import must be reconciled before changing receipt status'; END IF;
 END IF;
 IF TG_OP='UPDATE' AND (
      OLD.offload_date IS DISTINCT FROM NEW.offload_date
      OR (OLD.status IS DISTINCT FROM NEW.status AND (NEW.status='OFFLOADED' OR (OLD.status='OFFLOADED' AND NEW.status='OTW')))
 ) THEN
   reason := public.properties_local_receipt_hold_reason(OLD.company_id,OLD.id);
   IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_local_receipt_state_guard BEFORE INSERT OR UPDATE OR DELETE ON public.containers
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_local_receipt_state();

CREATE FUNCTION public.properties_guard_local_offload_record()
RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE cid integer; owner_id integer; reason text;
BEGIN
 IF TG_OP='UPDATE' AND OLD.container_id IS DISTINCT FROM NEW.container_id THEN
   SELECT c.company_id INTO owner_id FROM public.containers c WHERE c.id=OLD.container_id;
   IF EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=owner_id) THEN
     RAISE EXCEPTION 'Cannot redirect an enrolled ERP offload record';
   END IF;
 END IF;
 cid := CASE WHEN TG_OP='DELETE' THEN OLD.container_id ELSE NEW.container_id END;
 SELECT c.company_id INTO owner_id FROM public.containers c WHERE c.id=cid;
 reason := public.properties_local_receipt_hold_reason(owner_id,cid);
 IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER properties_local_offload_record_guard BEFORE INSERT OR UPDATE OR DELETE ON public.container_offloads
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_local_offload_record();
