-- Internal order ledger. A hold never changes inventory, cost or vouchers.
CREATE TABLE public.retail_online_orders (
  company_id integer NOT NULL REFERENCES public.companies(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  request_hash text NOT NULL,
  customer_name text NOT NULL,
  phone text NOT NULL,
  area text NOT NULL,
  fulfillment text NOT NULL CHECK (fulfillment IN ('delivery','pickup')),
  address text,
  notes text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled','expired','completed')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '24 hours',
  decided_at timestamptz,
  decided_by varchar REFERENCES public.users(id),
  PRIMARY KEY (company_id,id),
  UNIQUE (company_id,request_id),
  CHECK (expires_at > created_at),
  CHECK (fulfillment <> 'delivery' OR nullif(trim(address),'') IS NOT NULL)
);
CREATE INDEX retail_online_expiry ON public.retail_online_orders(expires_at) WHERE status='pending';
CREATE INDEX retail_online_phone ON public.retail_online_orders(company_id,phone) WHERE status='pending';

CREATE TABLE public.retail_online_allocations (
  company_id integer NOT NULL,
  order_id uuid NOT NULL,
  variant_id integer NOT NULL REFERENCES public.retail_product_variants(id),
  location_id integer NOT NULL REFERENCES public.locations(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(20,6) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (company_id,order_id,variant_id,location_id),
  FOREIGN KEY (company_id,order_id) REFERENCES public.retail_online_orders(company_id,id)
);
CREATE INDEX retail_online_inventory ON public.retail_online_allocations(company_id,variant_id,location_id);

ALTER TABLE public.retail_online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retail_online_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY retail_order_scope ON public.retail_online_orders
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));
CREATE POLICY retail_allocation_scope ON public.retail_online_allocations
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));

-- Reads release stock exactly at the deadline, even during scheduler downtime.
CREATE VIEW public.retail_active_holds WITH (security_invoker=true) AS
  SELECT a.company_id,a.variant_id,a.location_id,sum(a.quantity) AS reserved
  FROM public.retail_online_allocations a JOIN public.retail_online_orders o
    ON o.company_id=a.company_id AND o.id=a.order_id
  WHERE o.status='approved' OR (o.status='pending' AND o.expires_at>statement_timestamp())
  GROUP BY a.company_id,a.variant_id,a.location_id;

-- Other stock writers also lock this inventory row. Do not allow an issue,
-- deletion or relocation to consume units promised to an online customer.
CREATE FUNCTION public.guard_retail_online_hold() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE held bigint;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.company_id,NEW.variant_id,NEW.location_id) =
      (OLD.company_id,OLD.variant_id,OLD.location_id) AND NEW.quantity>=OLD.quantity THEN
    RETURN NEW;
  END IF;
  SELECT reserved INTO held FROM public.retail_active_holds
    WHERE company_id=OLD.company_id AND variant_id=OLD.variant_id AND location_id=OLD.location_id;
  IF held IS NOT NULL AND (TG_OP='DELETE' OR NEW.quantity<held OR
      (NEW.company_id,NEW.variant_id,NEW.location_id)<>(OLD.company_id,OLD.variant_id,OLD.location_id)) THEN
    RAISE EXCEPTION 'Stock reserved for online orders' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER retail_online_inventory_guard BEFORE DELETE OR UPDATE ON public.retail_variant_inventory
  FOR EACH ROW EXECUTE FUNCTION public.guard_retail_online_hold();
