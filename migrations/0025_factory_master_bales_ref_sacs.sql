-- Independent manually entered factory stock. No legacy stock, production or
-- accounting rows are inserted or changed. POS and reporting are later phases.
CREATE UNIQUE INDEX factory_bale_products_master_scope_uidx ON factory_bale_products (company_id, id);
CREATE UNIQUE INDEX locations_master_bale_scope_uidx ON locations (company_id, id);

CREATE TABLE factory_master_bales (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id),
  product_id integer NOT NULL,
  location_id integer NOT NULL,
  reference_number text GENERATED ALWAYS AS ('MB-'::text || id::text) STORED NOT NULL UNIQUE,
  original_weight_kg numeric(15,3) NOT NULL,
  business_date date NOT NULL,
  notes text,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  allocation_version bigint NOT NULL DEFAULT 0,
  CONSTRAINT factory_master_bales_scope_uq UNIQUE (company_id, id),
  CONSTRAINT factory_master_bales_product_fk FOREIGN KEY (company_id, product_id)
    REFERENCES factory_bale_products(company_id, id),
  CONSTRAINT factory_master_bales_location_fk FOREIGN KEY (company_id, location_id)
    REFERENCES locations(company_id, id),
  CONSTRAINT factory_master_bales_weight_ck CHECK
    (original_weight_kg > 0 AND original_weight_kg < 'Infinity'::numeric),
  CONSTRAINT factory_master_bales_actor_ck CHECK (btrim(created_by) <> '')
);
CREATE INDEX factory_master_bales_filter_idx ON factory_master_bales (company_id, location_id, business_date);
ALTER TABLE factory_master_bales ENABLE ROW LEVEL SECURITY;
ALTER TABLE factory_master_bales FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_master_bales_company_scope_policy ON factory_master_bales
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

-- The sack inherits product and location from its master; it cannot have a
-- different product or company. A void retains the reference and restores kg.
CREATE TABLE factory_ref_sacs (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  master_bale_id integer NOT NULL,
  reference_number text GENERATED ALWAYS AS ('REFSAC-'::text || id::text) STORED NOT NULL UNIQUE,
  weight_kg numeric(15,3) NOT NULL,
  selling_price numeric(20,2) NOT NULL,
  currency_code varchar(10) NOT NULL DEFAULT 'USD',
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by varchar,
  CONSTRAINT factory_ref_sacs_parent_fk FOREIGN KEY (company_id, master_bale_id)
    REFERENCES factory_master_bales(company_id, id),
  CONSTRAINT factory_ref_sacs_weight_ck CHECK (weight_kg > 0 AND weight_kg < 'Infinity'::numeric),
  CONSTRAINT factory_ref_sacs_price_ck CHECK (selling_price >= 0 AND selling_price < 'Infinity'::numeric),
  CONSTRAINT factory_ref_sacs_currency_ck CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT factory_ref_sacs_actor_ck CHECK (btrim(created_by) <> ''),
  CONSTRAINT factory_ref_sacs_void_ck CHECK (
    (voided_at IS NULL AND voided_by IS NULL) OR
    (voided_at IS NOT NULL AND voided_by IS NOT NULL AND btrim(voided_by) <> '' AND voided_at >= created_at)
  )
);
CREATE INDEX factory_ref_sacs_parent_idx ON factory_ref_sacs (company_id, master_bale_id);
ALTER TABLE factory_ref_sacs ENABLE ROW LEVEL SECURITY;
ALTER TABLE factory_ref_sacs FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_ref_sacs_company_scope_policy ON factory_ref_sacs
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE FUNCTION factory_master_bale_identity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Master bales cannot be hard deleted' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM companies WHERE id = NEW.company_id AND active
        AND company_type IN ('factory', 'factory_v2')
    ) THEN
      RAISE EXCEPTION 'An active factory company is required' USING ERRCODE = '23514';
    END IF;
  ELSIF ROW(NEW.id, NEW.company_id, NEW.product_id, NEW.location_id,
            NEW.original_weight_kg, NEW.created_by, NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id, OLD.company_id, OLD.product_id, OLD.location_id,
                        OLD.original_weight_kg, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'Master bale stock identity and original weight are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER factory_master_bale_identity_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON factory_master_bales
  FOR EACH ROW EXECUTE FUNCTION factory_master_bale_identity_guard();

CREATE FUNCTION factory_ref_sac_identity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Void a REF SAC instead of deleting it' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.voided_at IS NOT NULL OR NEW.voided_by IS NOT NULL THEN
      RAISE EXCEPTION 'A new REF SAC must be available' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF OLD.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'A voided REF SAC is immutable' USING ERRCODE = '23514';
    END IF;
    IF ROW(NEW.id, NEW.company_id, NEW.master_bale_id, NEW.weight_kg, NEW.created_by, NEW.created_at)
      IS DISTINCT FROM ROW(OLD.id, OLD.company_id, OLD.master_bale_id, OLD.weight_kg, OLD.created_by, OLD.created_at) THEN
      RAISE EXCEPTION 'REF SAC stock identity and weight are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER factory_ref_sac_identity_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON factory_ref_sacs
  FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_identity_guard();

-- A real update of the parent serializes competing allocations. At READ
-- COMMITTED the following SELECT sees the preceding committed allocation; at
-- stronger isolation a concurrent parent update fails with a serialization
-- error instead of silently oversubscribing the bale. No cached kg balance
-- exists to drift. Voided rows are excluded but their identities are retained.
CREATE FUNCTION factory_ref_sac_weight_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  capacity numeric;
  allocated numeric;
BEGIN
  UPDATE factory_master_bales SET allocation_version = allocation_version + 1
    WHERE company_id = NEW.company_id AND id = NEW.master_bale_id
    RETURNING original_weight_kg INTO capacity;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Master bale not found in the company' USING ERRCODE = '23503';
  END IF;
  SELECT COALESCE(SUM(weight_kg), 0) INTO allocated FROM factory_ref_sacs
    WHERE company_id = NEW.company_id AND master_bale_id = NEW.master_bale_id AND voided_at IS NULL;
  IF allocated > capacity THEN
    RAISE EXCEPTION 'REF SAC weights exceed master bale capacity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER factory_ref_sac_weight_guard_trg
  AFTER INSERT OR UPDATE OF voided_at ON factory_ref_sacs
  FOR EACH ROW EXECUTE FUNCTION factory_ref_sac_weight_guard();
