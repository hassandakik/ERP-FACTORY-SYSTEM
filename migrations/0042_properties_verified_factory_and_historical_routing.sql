-- Phase 5: verified Factory exception and deferred historical-conversion fence.
-- Bring the previously manual receipt schema into disposable migration order.
DO $ready$
BEGIN
  IF to_regprocedure('public.erp_company_scope_matches(integer)') IS NULL THEN
    RAISE EXCEPTION 'Apply the existing fail-closed company-scope RLS migration before Phase 6.';
  END IF;
END $ready$;

-- This table is only a durable record of the operator-driven Normal ERP
-- PO Import. It is NOT an intercompany transfer, Factory receivable posting,
-- or proof of an automatic supplier payment.
CREATE TABLE IF NOT EXISTS public.factory_dispatch_erp_po_receipts (
  id BIGSERIAL PRIMARY KEY,
  erp_company_id INTEGER NOT NULL,
  factory_company_id INTEGER NOT NULL,
  factory_order_id INTEGER NOT NULL,
  factory_dispatch_id BIGINT NOT NULL,
  po_number VARCHAR(100) NOT NULL,
  container_number VARCHAR(100) NOT NULL,
  supplier_id INTEGER NOT NULL,
  supplier_code VARCHAR(50) NOT NULL,
  file_hash VARCHAR(64) NOT NULL,
  payload_fingerprint VARCHAR(64) NOT NULL,
  invoice_total NUMERIC(20,2) NOT NULL,
  file_name TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING_REVIEW',
  container_id INTEGER,
  import_log_id INTEGER,
  created_by_user_id TEXT NOT NULL,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  imported_at TIMESTAMPTZ,
  CONSTRAINT fd_erp_po_receipt_status_ck
    CHECK(status IN ('PENDING_REVIEW','IMPORTED')),
  CONSTRAINT fd_erp_po_receipt_amount_ck CHECK(invoice_total > 0),
  CONSTRAINT fd_erp_po_receipt_company_ck
    CHECK(erp_company_id > 0 AND factory_company_id > 0
      AND factory_order_id > 0 AND factory_dispatch_id > 0),
  CONSTRAINT fd_erp_po_receipt_complete_ck
    CHECK (
      (status = 'PENDING_REVIEW' AND container_id IS NULL AND import_log_id IS NULL AND imported_at IS NULL)
      OR (status = 'IMPORTED' AND container_id IS NOT NULL AND import_log_id IS NOT NULL AND imported_at IS NOT NULL)
    ),
  CONSTRAINT fd_erp_po_receipt_fingerprint_ck
    CHECK (length(payload_fingerprint)=64),
  CONSTRAINT fd_erp_po_receipt_canonical_ck
    CHECK (
      container_number = 'FD-'||factory_company_id::text||'-'||factory_order_id::text||'-'||factory_dispatch_id::text
      AND po_number = 'FDPO-'||factory_company_id::text||'-'||factory_order_id::text||'-'||factory_dispatch_id::text
    )
);

-- Global source uniqueness (not only file hash, name, or ERP container).
-- This intentionally blocks importing one Factory truck to TWO ERP companies.
CREATE UNIQUE INDEX IF NOT EXISTS factory_dispatch_erp_po_receipts_origin_uq
  ON public.factory_dispatch_erp_po_receipts
    (factory_company_id,factory_order_id,factory_dispatch_id);
CREATE UNIQUE INDEX IF NOT EXISTS factory_dispatch_erp_po_receipts_container_uq
  ON public.factory_dispatch_erp_po_receipts (container_number);
CREATE UNIQUE INDEX IF NOT EXISTS factory_dispatch_erp_po_receipts_completed_container_uq
  ON public.factory_dispatch_erp_po_receipts (erp_company_id,container_id)
  WHERE container_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS factory_dispatch_erp_po_receipts_company_idx
  ON public.factory_dispatch_erp_po_receipts
    (erp_company_id,status,reserved_at DESC);

ALTER TABLE public.factory_dispatch_erp_po_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_dispatch_erp_po_receipts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS factory_dispatch_erp_po_receipts_scope ON public.factory_dispatch_erp_po_receipts;
CREATE POLICY factory_dispatch_erp_po_receipts_scope
  ON public.factory_dispatch_erp_po_receipts
  AS PERMISSIVE FOR ALL TO PUBLIC
  USING (erp_company_scope_matches(erp_company_id))
  WITH CHECK (erp_company_scope_matches(erp_company_id));

-- Once a Factory origin is reserved, it must never be silently changed to
-- a different trip, supplier, invoice amount or company. Allow exactly one
-- PENDING_REVIEW -> IMPORTED completion; a failed posting needs independent
-- reconciliation rather than direct legacy retry.
CREATE OR REPLACE FUNCTION public.guard_factory_dispatch_erp_po_receipt()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Factory dispatch ERP receipts cannot be deleted; reconcile the original PO/vouchers';
  END IF;
  IF NEW.erp_company_id IS DISTINCT FROM OLD.erp_company_id
    OR NEW.factory_company_id IS DISTINCT FROM OLD.factory_company_id
    OR NEW.factory_order_id IS DISTINCT FROM OLD.factory_order_id
    OR NEW.factory_dispatch_id IS DISTINCT FROM OLD.factory_dispatch_id
    OR NEW.po_number IS DISTINCT FROM OLD.po_number
    OR NEW.container_number IS DISTINCT FROM OLD.container_number
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    OR NEW.supplier_code IS DISTINCT FROM OLD.supplier_code
    OR NEW.file_hash IS DISTINCT FROM OLD.file_hash
    OR NEW.payload_fingerprint IS DISTINCT FROM OLD.payload_fingerprint
    OR NEW.invoice_total IS DISTINCT FROM OLD.invoice_total
    OR NEW.file_name IS DISTINCT FROM OLD.file_name
    OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
    OR NEW.reserved_at IS DISTINCT FROM OLD.reserved_at
  THEN
    RAISE EXCEPTION 'Cannot mutate Factory dispatch ERP import provenance';
  END IF;
  IF NOT (
    OLD.status = 'PENDING_REVIEW' AND NEW.status = 'IMPORTED'
    AND OLD.imported_at IS NULL AND NEW.imported_at IS NOT NULL
    AND NEW.container_id IS NOT NULL AND NEW.import_log_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Only completion of a pending Factory dispatch ERP import is permitted';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS factory_dispatch_erp_po_receipt_guard ON public.factory_dispatch_erp_po_receipts;
CREATE TRIGGER factory_dispatch_erp_po_receipt_guard
  BEFORE UPDATE OR DELETE ON public.factory_dispatch_erp_po_receipts
  FOR EACH ROW EXECUTE FUNCTION public.guard_factory_dispatch_erp_po_receipt();


ALTER TABLE public.factory_dispatch_erp_po_receipts
 -- Factory export schema is separately installed in some deployments. The
 -- trigger verifies the actual source identity; do not require a foreign key
 -- to an optional table at DDL time on a clean database.
 ADD COLUMN verified_export_id bigint,
 ADD COLUMN verified_export_fingerprint varchar(64),
 ADD COLUMN verified_source_fingerprint varchar(64),
 ADD CONSTRAINT properties_factory_export_evidence_ck CHECK (
  (verified_export_id IS NULL AND verified_export_fingerprint IS NULL AND verified_source_fingerprint IS NULL)
  OR(verified_export_id IS NOT NULL AND verified_export_fingerprint IS NOT NULL AND verified_source_fingerprint IS NOT NULL
     AND verified_export_fingerprint ~ '^[0-9a-f]{64}$' AND verified_source_fingerprint ~ '^[0-9a-f]{64}$'));
CREATE FUNCTION public.properties_verify_factory_reservation() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='UPDATE' THEN
   IF (NEW.verified_export_id,NEW.verified_export_fingerprint,NEW.verified_source_fingerprint) IS DISTINCT FROM
     (OLD.verified_export_id,OLD.verified_export_fingerprint,OLD.verified_source_fingerprint)
     THEN RAISE EXCEPTION 'Cannot amend verified Factory origin evidence'; END IF;
   RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=NEW.erp_company_id)
   AND NEW.verified_export_id IS NULL THEN RETURN NEW; END IF;
 IF NEW.verified_export_id IS NULL THEN RAISE EXCEPTION 'Enrolled Factory receipt requires the original posted export and exact authorized target'; END IF;
 IF to_regclass('public.factory_dispatch_trip_exports') IS NULL OR to_regclass('public.factory_dispatch_trip_financials') IS NULL OR to_regclass('public.factory_dispatch_trip_postings') IS NULL THEN
   RAISE EXCEPTION 'Install the Factory financial/export schema before using the verified enrolled Factory exception';
 END IF;
 IF NEW.verified_export_id IS NULL OR NOT public.erp_company_scope_matches(NEW.erp_company_id)
    OR NOT public.erp_company_scope_matches(NEW.factory_company_id)
    OR NOT EXISTS(SELECT 1 FROM public.factory_dispatch_trip_exports x
      JOIN public.factory_dispatch_trip_financials f ON f.id=x.financial_id AND f.company_id=x.company_id
       AND f.order_id=x.order_id AND f.dispatch_id=x.dispatch_id
      JOIN public.companies c ON c.id=x.company_id AND c.active AND c.company_type IN('factory','factory_v2')
      JOIN public.suppliers s ON s.id=NEW.supplier_id AND s.company_id=NEW.erp_company_id AND s.active AND s.deleted_at IS NULL
      WHERE x.id=NEW.verified_export_id AND x.company_id=NEW.factory_company_id AND x.order_id=NEW.factory_order_id
       AND x.dispatch_id=NEW.factory_dispatch_id AND (x.target_erp_company_id IS NULL OR x.target_erp_company_id=NEW.erp_company_id)
       AND x.po_number=NEW.po_number AND x.erp_container_number=NEW.container_number
       AND x.supplier_code=NEW.supplier_code AND s.code=x.supplier_code
       AND x.export_fingerprint=NEW.verified_export_fingerprint AND x.source_fingerprint=NEW.verified_source_fingerprint
       AND x.source_fingerprint=f.source_fingerprint AND f.status IN('POSTED','CONSOLIDATED')
       AND x.snapshot_revision=f.snapshot_revision AND x.snapshot_revision=f.posting_revision
       AND (x.preview->>'supplierInvoiceTotal')::numeric=NEW.invoice_total
       AND EXISTS(SELECT 1 FROM public.factory_dispatch_trip_postings p WHERE p.financial_id=f.id AND p.company_id=f.company_id
         AND p.order_id=f.order_id AND p.dispatch_id=f.dispatch_id AND p.kind='POST'
         AND p.posting_revision=f.posting_revision AND p.source_fingerprint=f.source_fingerprint))
 THEN RAISE EXCEPTION 'Enrolled Factory receipt requires the original posted export and exact authorized target'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER properties_verified_factory_reservation BEFORE INSERT OR UPDATE ON public.factory_dispatch_erp_po_receipts
 FOR EACH ROW EXECUTE FUNCTION public.properties_verify_factory_reservation();
CREATE OR REPLACE FUNCTION public.properties_guard_new_container()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.properties_purchasing_enrollments e WHERE e.erp_company_id=NEW.company_id) THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.company_id=NEW.company_id THEN RETURN NEW; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.factory_dispatch_erp_po_receipts f WHERE f.erp_company_id=NEW.company_id
       AND f.container_number=NEW.container_number AND f.supplier_id=NEW.supplier_id
       AND f.status='PENDING_REVIEW' AND f.container_id IS NULL AND f.invoice_total=NEW.grand_total AND f.verified_export_id IS NOT NULL) THEN
    RAISE EXCEPTION 'External container purchases must originate in Properties (verified Factory receipt exception only)';
  END IF;
  RETURN NEW;
END $guard$;

CREATE OR REPLACE FUNCTION public.properties_guard_new_po()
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
         AND b.state='confirmed' AND b.origin_kind='excel') THEN RETURN NEW; END IF;
  -- A conversion UPDATE queued before enrollment may finish after it.
  -- Match the OLD immutable PO identity; never permit a historical INSERT.
  IF TG_OP='UPDATE' THEN
    IF EXISTS(SELECT 1 FROM public.purchase_orders p
      JOIN public.containers c ON c.id=p.container_id
      JOIN public.intercompany_trades t ON t.destination_po_id=p.id AND t.physical_container_id=c.id
      JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
      JOIN public.intercompany_import_batches b ON b.id=bc.batch_id
      JOIN public.intercompany_relationship_policies r ON r.id=t.relationship_id
      JOIN public.intercompany_audit_events a ON a.event_type='properties-historical-otw-converted'
        AND a.event_key='properties-historical-otw:v1:'||c.id AND a.source_reference=t.id::text
        AND a.source_company_id=e.properties_company_id AND a.relationship_id=e.relationship_id
      WHERE p.id=NEW.id AND OLD.id=NEW.id AND OLD.company_id=e.erp_company_id AND OLD.container_id=c.id
        AND p.company_id=e.erp_company_id AND p.supplier_id=r.destination_supplier_id
        AND c.company_id=e.properties_company_id AND t.source_company_id=e.properties_company_id
        AND t.destination_company_id=e.erp_company_id AND t.relationship_id=e.relationship_id AND t.state='active'
        AND b.origin_kind='historical-po' AND b.state='confirmed' AND b.source_company_id=e.properties_company_id
        AND a.payload#>>'{manifest,originalPo,id}'=OLD.id::text
        AND a.payload#>>'{manifest,originalPo,companyId}'=OLD.company_id::text
        AND a.payload#>>'{manifest,originalPo,supplierId}'=OLD.supplier_id::text
        AND a.payload#>>'{manifest,originalPo,poNumber}'=OLD.po_number
        AND a.payload#>>'{manifest,originalPo,voucherId}'=OLD.voucher_id::text
        AND a.payload#>>'{manifest,destinationPurchaseVoucherId}'=p.voucher_id::text
        AND a.payload#>>'{manifest,destinationPoId}'=p.id::text) THEN RETURN NEW; END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM public.purchase_orders p JOIN public.containers c ON c.id=p.container_id
       JOIN public.factory_dispatch_erp_po_receipts f ON f.erp_company_id=p.company_id AND f.container_number=c.container_number
         AND f.po_number=p.po_number AND f.supplier_id=p.supplier_id
       WHERE p.id=NEW.id AND p.company_id=e.erp_company_id AND c.company_id=e.erp_company_id
         AND c.supplier_id=p.supplier_id AND f.invoice_total=c.grand_total AND f.verified_export_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.vouchers v WHERE v.id=p.voucher_id AND v.company_id=p.company_id AND v.voucher_type='Purchase' AND NOT v.optional AND v.deleted_at IS NULL AND v.total_amount=f.invoice_total)
         AND (f.status='PENDING_REVIEW' OR (f.status='IMPORTED' AND f.container_id=c.id))) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'New ERP container PO requires the enrolled Properties trade or exact Factory origin';
END $guard$;

