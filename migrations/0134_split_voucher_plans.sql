-- Company-scoped monthly voucher plans. Each plan and its upfront posting
-- commit together. The scheduler locks the plan before posting a due journal.
CREATE TABLE public.split_voucher_plans (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  request_id text NOT NULL,
  input jsonb NOT NULL,
  periods jsonb NOT NULL,
  upfront_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  upfront_fingerprint text,
  next_run_date date,
  cancelled boolean DEFAULT false NOT NULL,
  last_error text,
  created_by text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX split_voucher_plans_company_request_unique ON public.split_voucher_plans(company_id, request_id);
CREATE INDEX split_voucher_plans_due_idx ON public.split_voucher_plans(cancelled, next_run_date);

ALTER TABLE public.split_voucher_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY split_voucher_plans_company_scope_policy ON public.split_voucher_plans
  USING ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
