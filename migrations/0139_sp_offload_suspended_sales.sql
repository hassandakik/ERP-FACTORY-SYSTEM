-- Golden Coast POS sales made optional because the Supplier Partner container
-- that supplied their stock had its offload reversed. The next offload of the
-- container posts them again and stamps restored_at. A sale whose cash
-- settlement was retired with it, in both companies, keeps what that settlement
-- moved to the supplier payable in settlement_payable_usd, so the same
-- settlement is posted again with the sale; null when it had none.
-- A sale is held by one reversal at a time.
CREATE TABLE public.sp_offload_suspended_sales (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  sp_container_id integer NOT NULL REFERENCES public.sp_containers(id) ON DELETE RESTRICT,
  voucher_id integer NOT NULL REFERENCES public.vouchers(id) ON DELETE CASCADE,
  location_id integer NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  settlement_payable_usd numeric(20, 2),
  suspended_by text,
  suspended_at timestamp with time zone DEFAULT now() NOT NULL,
  restored_by text,
  restored_at timestamp with time zone
);
CREATE UNIQUE INDEX sp_offload_suspended_sales_held_voucher_unique
  ON public.sp_offload_suspended_sales(voucher_id) WHERE restored_at IS NULL;
CREATE INDEX sp_offload_suspended_sales_container_idx
  ON public.sp_offload_suspended_sales(company_id, sp_container_id);

ALTER TABLE public.sp_offload_suspended_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY sp_offload_suspended_sales_company_scope_policy ON public.sp_offload_suspended_sales
  USING ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
