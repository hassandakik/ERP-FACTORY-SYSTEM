-- POS sales made optional because the container that supplied their stock had
-- its offload reversed. The next offload of the container posts them again and
-- stamps restored_at. A sale is held by one reversal at a time.
CREATE TABLE public.container_offload_suspended_sales (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  container_id integer NOT NULL REFERENCES public.containers(id) ON DELETE CASCADE,
  voucher_id integer NOT NULL REFERENCES public.vouchers(id) ON DELETE CASCADE,
  location_id integer NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  suspended_by text,
  suspended_at timestamp with time zone DEFAULT now() NOT NULL,
  restored_by text,
  restored_at timestamp with time zone
);
CREATE UNIQUE INDEX container_offload_suspended_sales_held_voucher_unique
  ON public.container_offload_suspended_sales(voucher_id) WHERE restored_at IS NULL;
CREATE INDEX container_offload_suspended_sales_container_idx
  ON public.container_offload_suspended_sales(company_id, container_id);

ALTER TABLE public.container_offload_suspended_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY container_offload_suspended_sales_company_scope_policy ON public.container_offload_suspended_sales
  USING ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
