-- Review records are deliberately separate from rental contracts. The
-- scheduler cannot turn a draft into a due period or payment.
CREATE TABLE public.mali_depot_contract_drafts (
  company_id integer PRIMARY KEY REFERENCES public.companies(id) ON DELETE RESTRICT CHECK (company_id = 9),
  unit_id integer NOT NULL REFERENCES public.property_units(id) ON DELETE RESTRICT,
  tenant_name text NOT NULL CHECK (char_length(btrim(tenant_name)) BETWEEN 1 AND 160),
  prepaid_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  expense_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  start_date date NOT NULL DEFAULT '2026-01-28' CHECK (start_date = '2026-01-28'),
  currency text NOT NULL DEFAULT 'CFA' CHECK (currency = 'CFA'),
  rental_amount numeric(20,2) NOT NULL DEFAULT 750000 CHECK (rental_amount = 750000),
  opening_amount numeric(20,2) NOT NULL DEFAULT 0 CHECK (opening_amount = 0),
  billing_policy text NOT NULL DEFAULT 'CALENDAR_MONTH' CHECK (billing_policy = 'CALENDAR_MONTH'),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status = 'DRAFT'),
  created_by varchar NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (prepaid_account_id <> expense_account_id)
);

ALTER TABLE public.mali_depot_contract_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mali_depot_contract_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY mali_depot_contract_drafts_company_scope
  ON public.mali_depot_contract_drafts
  USING (public.erp_company_scope_matches(company_id))
  WITH CHECK (public.erp_company_scope_matches(company_id));

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='erp_app') THEN
    GRANT SELECT, INSERT ON public.mali_depot_contract_drafts TO erp_app;
    REVOKE UPDATE, DELETE ON public.mali_depot_contract_drafts FROM erp_app;
  END IF;
END
$grants$;
