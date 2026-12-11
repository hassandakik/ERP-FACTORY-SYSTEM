-- Expand only. Existing companies and contracts retain anniversary billing;
-- application provisioning snapshots calendar-month terms only for new data.
ALTER TABLE public.companies
  ADD COLUMN rental_billing_default text NOT NULL DEFAULT 'ANNIVERSARY',
  ADD CONSTRAINT companies_rental_billing_default_check
    CHECK (rental_billing_default IN ('ANNIVERSARY', 'CALENDAR_MONTH'));

ALTER TABLE public.property_contracts
  ADD COLUMN billing_policy text NOT NULL DEFAULT 'ANNIVERSARY',
  ADD COLUMN opening_proration text NOT NULL DEFAULT 'ACTUAL_DAYS',
  ADD COLUMN opening_amount numeric(20,2),
  ADD CONSTRAINT property_contracts_billing_policy_check
    CHECK (billing_policy IN ('ANNIVERSARY', 'CALENDAR_MONTH')),
  ADD CONSTRAINT property_contracts_opening_proration_check
    CHECK (opening_proration IN ('ACTUAL_DAYS')),
  ADD CONSTRAINT property_contracts_opening_amount_check
    CHECK (opening_amount IS NULL OR opening_amount >= 0);
