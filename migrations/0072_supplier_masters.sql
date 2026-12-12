-- One supplier master over the ERP and Factory supplier forks (audit item 4.4,
-- docs/engineering/single-masters.md).
--
-- ERP companies keep suppliers in `suppliers`; Factory companies keep them in
-- `factory_suppliers`. Both stay the tables the application writes for now.
-- `supplier_masters` holds one row per fork row, with the identity fields
-- both forks share (company, code, display name, contact, opening balance,
-- active/deleted state) and a link back to exactly one fork row.
--
-- Writers keep both in sync without any application change: the triggers
-- below upsert the master row on every INSERT/UPDATE of a fork row, and the
-- master's foreign key to its fork row is ON DELETE CASCADE, so a fork delete
-- (including company deletion) removes its master. The backfill at the end
-- creates the masters of the rows that exist today. Fields only one module
-- has (factory contact person, broker flag, locked raw-material cost, ERP
-- ledger account, tax id) stay on the fork.
--
-- Idempotent: IF NOT EXISTS / OR REPLACE throughout, the backfill upserts.

CREATE TABLE IF NOT EXISTS public.supplier_masters (
    id serial PRIMARY KEY,
    company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    source_kind varchar(10) NOT NULL,
    erp_supplier_id integer REFERENCES public.suppliers(id) ON DELETE CASCADE,
    factory_supplier_id integer REFERENCES public.factory_suppliers(id) ON DELETE CASCADE,
    code varchar(50),
    display_name text NOT NULL,
    phone text,
    email text,
    address text,
    opening_balance numeric(20,4) DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    deleted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT supplier_masters_erp_supplier_unique UNIQUE (erp_supplier_id),
    CONSTRAINT supplier_masters_factory_supplier_unique UNIQUE (factory_supplier_id),
    CONSTRAINT supplier_masters_one_fork CHECK (
      (source_kind = 'erp' AND erp_supplier_id IS NOT NULL AND factory_supplier_id IS NULL)
      OR (source_kind = 'factory' AND factory_supplier_id IS NOT NULL AND erp_supplier_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS supplier_masters_company_idx ON public.supplier_masters (company_id);

COMMENT ON TABLE public.supplier_masters IS
  'One row per supplier of either fork (suppliers / factory_suppliers); kept in sync by triggers. docs/engineering/single-masters.md';

CREATE OR REPLACE FUNCTION public.supplier_masters_sync_erp() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO public.supplier_masters AS m
    (company_id, source_kind, erp_supplier_id, code, display_name, phone, email, address,
     opening_balance, is_active, deleted_at, created_at, updated_at)
  VALUES
    (NEW.company_id, 'erp', NEW.id, NEW.code, NEW.legal_name, NEW.phone, NEW.email, NEW.address,
     COALESCE(NEW.opening_balance, 0), NEW.active, NEW.deleted_at, NEW.created_at, now())
  ON CONFLICT (erp_supplier_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    code = EXCLUDED.code,
    display_name = EXCLUDED.display_name,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    address = EXCLUDED.address,
    opening_balance = EXCLUDED.opening_balance,
    is_active = EXCLUDED.is_active,
    deleted_at = EXCLUDED.deleted_at,
    updated_at = now();
  RETURN NULL;
END
$fn$;

CREATE OR REPLACE FUNCTION public.supplier_masters_sync_factory() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO public.supplier_masters AS m
    (company_id, source_kind, factory_supplier_id, code, display_name, phone, email, address,
     opening_balance, is_active, deleted_at, created_at, updated_at)
  VALUES
    (NEW.company_id, 'factory', NEW.id, NULL, NEW.name, NEW.phone, NEW.email, NEW.address,
     COALESCE(NEW.opening_balance, 0), NEW.is_active, NULL, NEW.created_at, now())
  ON CONFLICT (factory_supplier_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    display_name = EXCLUDED.display_name,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    address = EXCLUDED.address,
    opening_balance = EXCLUDED.opening_balance,
    is_active = EXCLUDED.is_active,
    updated_at = now();
  RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS supplier_masters_sync ON public.suppliers;
CREATE TRIGGER supplier_masters_sync
  AFTER INSERT OR UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.supplier_masters_sync_erp();

DROP TRIGGER IF EXISTS supplier_masters_sync ON public.factory_suppliers;
CREATE TRIGGER supplier_masters_sync
  AFTER INSERT OR UPDATE ON public.factory_suppliers
  FOR EACH ROW EXECUTE FUNCTION public.supplier_masters_sync_factory();

-- Backfill: every existing fork row gets its master (re-running only refreshes).
INSERT INTO public.supplier_masters AS m
  (company_id, source_kind, erp_supplier_id, code, display_name, phone, email, address,
   opening_balance, is_active, deleted_at, created_at, updated_at)
SELECT s.company_id, 'erp', s.id, s.code, s.legal_name, s.phone, s.email, s.address,
       COALESCE(s.opening_balance, 0), s.active, s.deleted_at, s.created_at, now()
  FROM public.suppliers s
ON CONFLICT (erp_supplier_id) DO UPDATE SET
  company_id = EXCLUDED.company_id, code = EXCLUDED.code, display_name = EXCLUDED.display_name,
  phone = EXCLUDED.phone, email = EXCLUDED.email, address = EXCLUDED.address,
  opening_balance = EXCLUDED.opening_balance, is_active = EXCLUDED.is_active,
  deleted_at = EXCLUDED.deleted_at, updated_at = now();

INSERT INTO public.supplier_masters AS m
  (company_id, source_kind, factory_supplier_id, code, display_name, phone, email, address,
   opening_balance, is_active, deleted_at, created_at, updated_at)
SELECT f.company_id, 'factory', f.id, NULL, f.name, f.phone, f.email, f.address,
       COALESCE(f.opening_balance, 0), f.is_active, NULL, f.created_at, now()
  FROM public.factory_suppliers f
ON CONFLICT (factory_supplier_id) DO UPDATE SET
  company_id = EXCLUDED.company_id, display_name = EXCLUDED.display_name,
  phone = EXCLUDED.phone, email = EXCLUDED.email, address = EXCLUDED.address,
  opening_balance = EXCLUDED.opening_balance, is_active = EXCLUDED.is_active, updated_at = now();

-- Company-scope row security, the same policy shape as 0068.
ALTER TABLE public.supplier_masters ENABLE ROW LEVEL SECURITY;
DO $rls$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies
                  WHERE schemaname = 'public' AND tablename = 'supplier_masters'
                    AND policyname = 'supplier_masters_company_scope_policy') THEN
    CREATE POLICY supplier_masters_company_scope_policy ON public.supplier_masters
      USING (public.erp_company_scope_matches(company_id))
      WITH CHECK (public.erp_company_scope_matches(company_id));
  END IF;
END
$rls$;
