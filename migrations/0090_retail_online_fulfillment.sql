-- A location is fulfilled by exactly one POS sale. Retain original allocations.
CREATE TABLE public.retail_online_fulfillments (
  company_id integer NOT NULL,
  order_id uuid NOT NULL,
  location_id integer NOT NULL REFERENCES public.locations(id),
  sale_id integer NOT NULL UNIQUE REFERENCES public.retail_pos_sales(id),
  actor_id varchar NOT NULL REFERENCES public.users(id),
  request_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (company_id,order_id,location_id),
  FOREIGN KEY (company_id,order_id) REFERENCES public.retail_online_orders(company_id,id)
);
ALTER TABLE public.retail_online_fulfillments ENABLE ROW LEVEL SECURITY;
CREATE POLICY retail_online_fulfillment_scope ON public.retail_online_fulfillments
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));

CREATE OR REPLACE VIEW public.retail_active_holds WITH (security_invoker=true) AS
  SELECT a.company_id,a.variant_id,a.location_id,sum(a.quantity) AS reserved
  FROM public.retail_online_allocations a JOIN public.retail_online_orders o
    ON o.company_id=a.company_id AND o.id=a.order_id
  WHERE (o.status='approved' OR (o.status='pending' AND o.expires_at>statement_timestamp()))
    AND NOT EXISTS (SELECT 1 FROM public.retail_online_fulfillments f
      WHERE f.company_id=a.company_id AND f.order_id=a.order_id AND f.location_id=a.location_id)
  GROUP BY a.company_id,a.variant_id,a.location_id;
