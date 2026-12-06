-- Preserve the exact value of mixed ordinary and tracked stock across writes.
-- Existing rows retain their recorded weighted-average basis until a tracked
-- transaction first changes them. Each basis also binds the projected row.
ALTER TABLE public.retail_variant_inventory ADD COLUMN sack_value_basis jsonb;
ALTER TABLE public.retail_variant_inventory ADD CONSTRAINT retail_sack_value_basis_valid
CHECK (sack_value_basis IS NULL OR (jsonb_typeof(sack_value_basis)='object'
 AND sack_value_basis ?& ARRAY['quantity','averageCost','value']
 AND jsonb_typeof(sack_value_basis->'quantity')='string' AND jsonb_typeof(sack_value_basis->'averageCost')='string'
 AND jsonb_typeof(sack_value_basis->'value')='string'
 AND sack_value_basis->>'value' ~ '^[0-9]{1,28}([.][0-9]{1,12})?$'
 AND (sack_value_basis->>'quantity')::numeric=quantity
 AND (sack_value_basis->>'averageCost')::numeric=average_cost
 AND quantity>=0 AND (quantity<>0 OR (sack_value_basis->>'value')::numeric=0)));
CREATE FUNCTION public.retail_guard_sack_inventory_basis() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN

   IF (NEW.company_id,NEW.location_id,NEW.variant_id)=(OLD.company_id,OLD.location_id,OLD.variant_id) THEN
   IF NEW.quantity=OLD.quantity AND NEW.average_cost=OLD.average_cost AND NEW.sack_value_basis IS NOT DISTINCT FROM OLD.sack_value_basis THEN RETURN NEW; END IF;
   IF NEW.sack_value_basis IS DISTINCT FROM OLD.sack_value_basis AND NEW.sack_value_basis IS NOT NULL THEN RETURN NEW; END IF;
   END IF;
 END IF;
 IF EXISTS (SELECT 1 FROM public.retail_stock_operations s WHERE s.company_id=OLD.company_id
    AND s.operation_type='pending_sack' AND s.metadata->>'status'='submitted'
    AND (s.metadata->'batches' @> jsonb_build_array(jsonb_build_object('variantId',OLD.variant_id,'locationId',OLD.location_id,'status','available'))
      OR s.metadata->'batches' @> jsonb_build_array(jsonb_build_object('variantId',OLD.variant_id,'locationId',OLD.location_id,'status','receiving')))) THEN
   RAISE EXCEPTION 'Tracked sack inventory requires an exact movement basis';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 NEW.sack_value_basis=NULL;
 RETURN NEW;
END;
$$;
CREATE TRIGGER retail_guard_sack_stock BEFORE UPDATE OR DELETE ON public.retail_variant_inventory
FOR EACH ROW EXECUTE FUNCTION public.retail_guard_sack_inventory_basis();
