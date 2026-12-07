-- Phase 5: enrolled Factory imports must reconcile exact persisted ERP
-- purchase, line, charge, local supplier voucher and import-log evidence.
-- Existing non-enrolled Factory receipts are not rewritten or re-certified.
ALTER TABLE public.factory_dispatch_erp_po_receipts
 ADD COLUMN verified_import_manifest jsonb;

CREATE FUNCTION public.properties_assert_factory_receipt_completion(r public.factory_dispatch_erp_po_receipts)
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
   AND c.supplier_id=r.supplier_id AND c.deleted_at IS NULL AND c.status='OTW'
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

CREATE FUNCTION public.properties_guard_factory_import_manifest()
RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE
 m jsonb := NEW.verified_import_manifest;
 src RECORD;
BEGIN
 IF TG_OP='UPDATE' THEN
   IF m IS DISTINCT FROM OLD.verified_import_manifest
   THEN RAISE EXCEPTION 'Cannot change verified Factory import reconciliation evidence'; END IF;
   IF NEW.verified_export_id IS NOT NULL AND NEW.status='IMPORTED'
   THEN PERFORM public.properties_assert_factory_receipt_completion(NEW); END IF;
   RETURN NEW;
 END IF;
 IF NEW.verified_export_id IS NULL THEN
   IF m IS NOT NULL THEN RAISE EXCEPTION 'Factory manifest requires a verified export'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.status IS DISTINCT FROM 'PENDING_REVIEW' OR NEW.container_id IS NOT NULL OR NEW.import_log_id IS NOT NULL OR NEW.imported_at IS NOT NULL
 THEN RAISE EXCEPTION 'Verified Factory import must start as pending reconciliation'; END IF;

 -- Optional Factory schema must exist, as required by the 0042 origin guard.
 IF to_regclass('public.factory_dispatch_trip_exports') IS NULL OR
    to_regclass('public.factory_dispatch_trip_financial_bales') IS NULL
 THEN RAISE EXCEPTION 'Install Factory export and frozen bale evidence before verified ERP import'; END IF;
 IF m IS NULL OR m->>'version' IS DISTINCT FROM '1' OR jsonb_typeof(m->'lines') IS DISTINCT FROM 'array'
   OR jsonb_typeof(m->'charges') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Verified Factory import requires its immutable reconciliation manifest'; END IF;

 SELECT x.preview,x.financial_id,x.snapshot_revision INTO src
 FROM public.factory_dispatch_trip_exports x
 WHERE x.id=NEW.verified_export_id AND x.company_id=NEW.factory_company_id
   AND x.order_id=NEW.factory_order_id AND x.dispatch_id=NEW.factory_dispatch_id
   AND x.export_fingerprint=NEW.verified_export_fingerprint AND x.source_fingerprint=NEW.verified_source_fingerprint;
 IF NOT FOUND OR jsonb_array_length(m->'lines')=0
   OR jsonb_array_length(m->'lines') IS DISTINCT FROM (src.preview->>'rowCount')::integer
   OR m->>'goodsTotal' IS DISTINCT FROM src.preview->>'goodsTotal'
   OR m->>'chargesTotal' IS DISTINCT FROM src.preview->>'chargesTotal'
   OR m->>'invoiceTotal' IS DISTINCT FROM src.preview->>'supplierInvoiceTotal'
   OR m->'charges' IS DISTINCT FROM src.preview->'charges'
   OR (m->>'invoiceTotal')::numeric IS DISTINCT FROM NEW.invoice_total
 THEN RAISE EXCEPTION 'Verified Factory manifest does not match original exported invoice'; END IF;

 IF EXISTS(
   WITH manifest AS (
     SELECT "articleCode" AS code,"stockItemId" AS stock_id,quantity,rate,"lineTotal" AS total
     FROM jsonb_to_recordset(m->'lines') AS x("articleCode" text,"stockItemId" integer,quantity numeric,rate numeric,"lineTotal" numeric)
   ), source_rows AS (
     SELECT upper(btrim(b.article_code)) AS code,count(*)::numeric AS quantity
     FROM public.factory_dispatch_trip_financial_bales b
     WHERE b.financial_id=src.financial_id AND b.company_id=NEW.factory_company_id
       AND b.order_id=NEW.factory_order_id AND b.dispatch_id=NEW.factory_dispatch_id
       AND b.snapshot_revision=src.snapshot_revision
     GROUP BY upper(btrim(b.article_code))
   ), rates AS (
     SELECT "articleCode" AS code,rate FROM jsonb_to_recordset(src.preview->'rates') AS x("articleCode" text,rate numeric)
   ), expected AS (
     SELECT COALESCE(s.code,r.code) AS code,s.quantity,r.rate,s.quantity*r.rate AS total FROM source_rows s FULL JOIN rates r USING(code)
   )
   (SELECT code,quantity,rate,total FROM manifest EXCEPT ALL SELECT * FROM expected)
   UNION ALL (SELECT * FROM expected EXCEPT ALL SELECT code,quantity,rate,total FROM manifest)
 ) OR EXISTS(
   SELECT 1 FROM jsonb_to_recordset(m->'lines') AS x("articleCode" text,"stockItemId" integer)
   WHERE NOT EXISTS(
     SELECT 1 FROM public.stock_items s
     WHERE s.id=x."stockItemId" AND s.company_id=NEW.erp_company_id AND s.active AND s.deleted_at IS NULL
       AND (s.code=x."articleCode" OR (
         NOT EXISTS(SELECT 1 FROM public.stock_items direct
           WHERE direct.company_id=NEW.erp_company_id AND direct.code=x."articleCode" AND direct.deleted_at IS NULL)
         AND EXISTS(SELECT 1 FROM public.stock_item_code_aliases a
           WHERE a.company_id=NEW.erp_company_id AND a.alias_code=x."articleCode" AND a.stock_item_id=s.id)
       ))
   )
 ) OR (SELECT count(DISTINCT "stockItemId") FROM jsonb_to_recordset(m->'lines') AS x("stockItemId" integer))<>jsonb_array_length(m->'lines')
 THEN RAISE EXCEPTION 'Verified Factory manifest does not match frozen article quantities, reviewed rates and distinct ERP stock identities'; END IF;
 RETURN NEW;
END $guard$;

CREATE TRIGGER properties_factory_manifest_guard
 BEFORE INSERT OR UPDATE ON public.factory_dispatch_erp_po_receipts
 FOR EACH ROW EXECUTE FUNCTION public.properties_guard_factory_import_manifest();
