CREATE TABLE public.factory_pending_bales (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  erp_location_id integer NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  request_id text NOT NULL,
  request_index integer NOT NULL,
  details jsonb NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  final_reference text,
  finalized_at timestamp with time zone,
  CONSTRAINT factory_pending_bales_request_uk UNIQUE (company_id, request_id, request_index),
  CONSTRAINT factory_pending_bales_final_pair_ck CHECK ((final_reference IS NULL) = (finalized_at IS NULL))
);
CREATE INDEX factory_pending_bales_company_idx ON public.factory_pending_bales (company_id, finalized_at);
ALTER TABLE public.factory_pending_bales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_pending_bales FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_pending_bales_company_scope_policy ON public.factory_pending_bales
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
