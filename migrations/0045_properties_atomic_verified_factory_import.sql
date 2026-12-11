-- Enrolled verified Factory imports are now transaction-owned: an incomplete
-- verified reservation may not commit. Unverified legacy receipts and already
-- committed pending receipts are not rewritten, silently retried or certified.
CREATE FUNCTION public.properties_require_atomic_factory_receipt()
RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE
 saved public.factory_dispatch_erp_po_receipts%ROWTYPE;
 effective date;
BEGIN
 IF NEW.verified_export_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO saved FROM public.factory_dispatch_erp_po_receipts WHERE id=NEW.id;
 IF NOT FOUND OR saved.status IS DISTINCT FROM 'IMPORTED' THEN
   RAISE EXCEPTION 'Verified Factory import must complete atomically with its original purchase evidence';
 END IF;
 SELECT e.effective_date INTO effective FROM public.properties_purchasing_enrollments e
 WHERE e.erp_company_id=saved.erp_company_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified Factory import requires active Properties enrollment'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.containers c
   JOIN public.purchase_orders p ON p.container_id=c.id AND p.company_id=c.company_id
   JOIN public.vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
   WHERE c.id=saved.container_id AND c.company_id=saved.erp_company_id
    AND c.import_date>=effective AND v.voucher_date=c.import_date)
 THEN RAISE EXCEPTION 'Verified Factory import date must match its purchase and be on or after enrollment'; END IF;
 PERFORM public.properties_assert_factory_receipt_completion(saved);
 RETURN NEW;
END $guard$;
CREATE CONSTRAINT TRIGGER properties_factory_atomic_receipt_guard
 AFTER INSERT OR UPDATE ON public.factory_dispatch_erp_po_receipts
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
 EXECUTE FUNCTION public.properties_require_atomic_factory_receipt();
