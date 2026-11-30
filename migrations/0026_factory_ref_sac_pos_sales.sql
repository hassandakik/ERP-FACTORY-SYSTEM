-- Additive REF SAC POS lifecycle. Existing sales and stock are not rewritten.
ALTER TABLE factory_pos_sales ADD COLUMN has_ref_sacs boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX factory_pos_sales_ref_sac_scope_uidx ON factory_pos_sales (company_id, id);

ALTER TABLE factory_ref_sacs ADD COLUMN sold_sale_id integer;
ALTER TABLE factory_ref_sacs ADD CONSTRAINT factory_ref_sacs_sold_sale_fk
  FOREIGN KEY (company_id, sold_sale_id) REFERENCES factory_pos_sales(company_id, id);
ALTER TABLE factory_ref_sacs ADD CONSTRAINT factory_ref_sacs_sold_or_void_ck
  CHECK (sold_sale_id IS NULL OR voided_at IS NULL);
CREATE INDEX factory_ref_sacs_sold_sale_idx ON factory_ref_sacs (company_id, sold_sale_id);

-- Historical snapshots stay on POS lines even after reversal and reselling.
-- The actual sack remains in its own table, so no ordinary bale is consumed.
-- Snapshot columns intentionally have no FK to offline-excluded sack rows.
ALTER TABLE factory_pos_sale_items ADD COLUMN ref_sac_reference text;
ALTER TABLE factory_pos_sale_items ADD COLUMN ref_sac_weight_kg numeric(15,3);
ALTER TABLE factory_pos_sale_items ADD CONSTRAINT factory_pos_sale_items_ref_sac_ck CHECK (
  (ref_sac_reference IS NULL AND ref_sac_weight_kg IS NULL)
  OR (ref_sac_reference IS NOT NULL AND ref_sac_reference ~ '^REFSAC-[1-9][0-9]{0,9}$'
      AND ref_sac_weight_kg IS NOT NULL AND ref_sac_weight_kg > 0
      AND ref_sac_weight_kg < 'Infinity'::numeric AND quantity = 1 AND product_id IS NOT NULL)
);
CREATE UNIQUE INDEX factory_pos_sale_items_ref_sac_uidx
  ON factory_pos_sale_items (company_id, sale_id, ref_sac_reference) WHERE ref_sac_reference IS NOT NULL;

CREATE FUNCTION factory_ref_sac_pos_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  master_location integer;
  master_product integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.sold_sale_id IS NOT NULL THEN
      RAISE EXCEPTION 'New REF SACs must be unsold' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.sold_sale_id IS NOT NULL THEN
    IF ROW(NEW.selling_price, NEW.currency_code, NEW.voided_at, NEW.voided_by)
       IS DISTINCT FROM ROW(OLD.selling_price, OLD.currency_code, OLD.voided_at, OLD.voided_by) THEN
      RAISE EXCEPTION 'A sold REF SAC cannot be repriced or voided' USING ERRCODE = '23514';
    END IF;
    IF NEW.sold_sale_id IS DISTINCT FROM OLD.sold_sale_id THEN
      IF NEW.sold_sale_id IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM factory_pos_sales ps WHERE ps.company_id = OLD.company_id
          AND ps.id = OLD.sold_sale_id AND ps.status = 'VOIDED'
      ) THEN
        RAISE EXCEPTION 'Reverse the original POS sale before releasing its REF SAC' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF NEW.sold_sale_id IS NOT NULL THEN
    IF NEW.voided_at IS NOT NULL OR OLD.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'A voided REF SAC cannot be sold' USING ERRCODE = '23514';
    END IF;
    SELECT location_id, product_id INTO master_location, master_product FROM factory_master_bales
      WHERE company_id = NEW.company_id AND id = NEW.master_bale_id;
    IF NOT EXISTS (
      SELECT 1 FROM factory_pos_sales ps JOIN factory_pos_sale_items pi
        ON pi.company_id = ps.company_id AND pi.sale_id = ps.id
      WHERE ps.company_id = NEW.company_id AND ps.id = NEW.sold_sale_id
        AND ps.has_ref_sacs AND ps.status = 'COMPLETED' AND ps.location_id = master_location
        AND ps.currency_code = NEW.currency_code AND pi.currency_code = NEW.currency_code
        AND pi.ref_sac_reference = OLD.reference_number AND pi.ref_sac_weight_kg = NEW.weight_kg
        AND pi.product_id = master_product AND pi.quantity = 1
        AND pi.unit_price = NEW.selling_price AND pi.total_amount = NEW.selling_price
    ) THEN
      RAISE EXCEPTION 'REF SAC sale snapshot does not match stock' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER factory_ref_sac_pos_guard_trg
  BEFORE INSERT OR UPDATE OF sold_sale_id, selling_price, currency_code, voided_at, voided_by ON factory_ref_sacs
  FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_pos_guard();

-- Reserve the scanner-normalized numeric REF SAC namespace for this stock.
-- Existing imported references are retained; only newly inserted or changed
-- ordinary identifiers are refused. Case, spacing and common separators
-- cannot create a second identity for the same printed barcode.
CREATE FUNCTION factory_ref_sac_normalize(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT regexp_replace(upper(value), '[[:space:]._-]+', '', 'g')
$$;
CREATE FUNCTION factory_ref_sac_reserved_barcode_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  col text;
  next_value text;
BEGIN
  FOREACH col IN ARRAY TG_ARGV LOOP
    next_value := to_jsonb(NEW) ->> col;
    IF TG_OP = 'UPDATE' THEN
      IF next_value IS NOT DISTINCT FROM (to_jsonb(OLD) ->> col) THEN
        CONTINUE;
      END IF;
    END IF;
    IF factory_ref_sac_normalize(next_value) ~ '^REFSAC[0-9]+$' THEN
      RAISE EXCEPTION 'REF SAC barcode namespace is reserved' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER factory_bales_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF reference_number, bale_code
  ON factory_bales FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('reference_number', 'bale_code');
CREATE TRIGGER production_bales_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF barcode_value, bale_code
  ON production_bales FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('barcode_value', 'bale_code');
CREATE TRIGGER bales_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF barcode
  ON bales FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('barcode');
CREATE TRIGGER pending_barcodes_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF barcode
  ON pending_barcodes FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('barcode');
CREATE TRIGGER bale_label_prints_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF reference_number
  ON bale_label_prints FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('reference_number');
CREATE TRIGGER factory_bale_products_ref_sac_namespace_trg BEFORE INSERT OR UPDATE OF code, article_code
  ON factory_bale_products FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_reserved_barcode_guard('code', 'article_code');
