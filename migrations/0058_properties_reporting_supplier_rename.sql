-- Supplier names are labels, not the identity used by the reporting pair.
-- Keep the existing reporting-pair trigger, stable keys and deletion fences.
-- This migration updates the trigger function only; it does not rename or move any records.
CREATE OR REPLACE FUNCTION public.properties_guard_reporting_supplier_master()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM public.properties_cutover_reporting_pairs x WHERE x.right_supplier_id=OLD.id) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot delete enrolled Properties partner supplier'; END IF;
   IF (NEW.id,NEW.company_id,NEW.code,NEW.active,NEW.deleted_at) IS DISTINCT FROM
      (OLD.id,OLD.company_id,OLD.code,OLD.active,OLD.deleted_at)
      THEN RAISE EXCEPTION 'Cannot redirect or disable verified Properties partner identity'; END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
