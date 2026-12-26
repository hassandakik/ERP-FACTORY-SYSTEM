-- One worker master over the ERP and Factory worker forks (audit item 4.4,
-- docs/engineering/single-masters.md), the same shape as supplier_masters (0072).
--
-- ERP companies keep people in `employees`; Factory companies keep them in
-- `factory_workers`. Both stay the tables the application writes.
-- `worker_masters` holds one row per fork row with the identity fields both
-- share and a link back to exactly one fork row. Triggers upsert the master on
-- every fork write and its foreign key cascades fork deletes. Pay rates,
-- balances, advances and documents stay on the forks.
--
-- The triggers must never make a write fail that succeeds without them:
--   - they run as the table owner (SECURITY DEFINER, closed to PUBLIC), so a
--     role that may write the fork needs no grant on the master, and row
--     security on the master (ENABLE, not FORCE) does not bind them. The fork's
--     own policy has already accepted the row;
--   - text columns have no length limit, empty columns become '' or a default,
--     and a row without a company is skipped;
--   - a fork row whose id is changed takes its master along (ON UPDATE CASCADE);
--   - an UPDATE that changes none of the shared columns (balances, salaries)
--     does not call the function at all.
--
-- Lock and scope: the forks are locked against writes (not reads) from CREATE
-- TABLE to commit, about a second for tens of thousands of rows. lock_timeout
-- makes a busy table fail this migration (rolled back as a whole) instead of
-- queueing requests. The maintenance scope, which ends with the transaction,
-- lets the backfill read every company.
--
-- Idempotent: IF NOT EXISTS / OR REPLACE throughout; the backfill inserts what
-- is missing and refreshes only rows that differ.
SET LOCAL lock_timeout = '10s';
SELECT set_config('app.company_scope_maintenance', 'on', true);

CREATE TABLE IF NOT EXISTS public.worker_masters (
    id serial PRIMARY KEY,
    company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    source_kind varchar(10) NOT NULL,
    erp_employee_id integer REFERENCES public.employees(id) ON DELETE CASCADE ON UPDATE CASCADE,
    factory_worker_id integer REFERENCES public.factory_workers(id) ON DELETE CASCADE ON UPDATE CASCADE,
    code text,
    display_name text NOT NULL,
    phone text,
    department text,
    is_active boolean DEFAULT true NOT NULL,
    joined_on date,
    deleted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT worker_masters_erp_employee_unique UNIQUE (erp_employee_id),
    CONSTRAINT worker_masters_factory_worker_unique UNIQUE (factory_worker_id),
    CONSTRAINT worker_masters_one_fork CHECK (
      (source_kind = 'erp' AND erp_employee_id IS NOT NULL AND factory_worker_id IS NULL)
      OR (source_kind = 'factory' AND factory_worker_id IS NOT NULL AND erp_employee_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS worker_masters_company_idx ON public.worker_masters (company_id);

COMMENT ON TABLE public.worker_masters IS
  'One row per person of either fork (employees / factory_workers); kept in sync by triggers. docs/engineering/single-masters.md';

CREATE OR REPLACE FUNCTION public.worker_masters_sync_erp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.worker_masters
    (company_id, source_kind, erp_employee_id, code, display_name, phone, department, is_active, joined_on, deleted_at, created_at)
  VALUES
    (NEW.company_id, 'erp', NEW.id,
     NEW.code,
     COALESCE(NEW.first_name, '') || ' ' || COALESCE(NEW.last_name, ''),
     NEW.phone,
     NEW.department,
     COALESCE(NEW.active, true),
     NEW.join_date,
     NEW.deleted_at,
     COALESCE(NEW.created_at, now()))
  ON CONFLICT (erp_employee_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    code = EXCLUDED.code,
    display_name = EXCLUDED.display_name,
    phone = EXCLUDED.phone,
    department = EXCLUDED.department,
    is_active = EXCLUDED.is_active,
    joined_on = EXCLUDED.joined_on,
    deleted_at = EXCLUDED.deleted_at,
    updated_at = now();
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.worker_masters_sync_erp() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.worker_masters_sync_factory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.worker_masters
    (company_id, source_kind, factory_worker_id, code, display_name, phone, department, is_active, joined_on, created_at)
  VALUES
    (NEW.company_id, 'factory', NEW.id,
     NEW.employee_code,
     COALESCE(NEW.full_name, ''),
     NEW.phone1,
     NEW.department,
     COALESCE(NEW.active, true),
     NEW.date_joined,
     COALESCE(NEW.created_at, now()))
  ON CONFLICT (factory_worker_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    code = EXCLUDED.code,
    display_name = EXCLUDED.display_name,
    phone = EXCLUDED.phone,
    department = EXCLUDED.department,
    is_active = EXCLUDED.is_active,
    joined_on = EXCLUDED.joined_on,
    updated_at = now();
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.worker_masters_sync_factory() FROM PUBLIC;

DROP TRIGGER IF EXISTS worker_masters_sync_insert ON public.employees;
CREATE TRIGGER worker_masters_sync_insert
  AFTER INSERT ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.worker_masters_sync_erp();
DROP TRIGGER IF EXISTS worker_masters_sync_update ON public.employees;
CREATE TRIGGER worker_masters_sync_update
  AFTER UPDATE ON public.employees
  FOR EACH ROW
  WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id
     OR OLD.code IS DISTINCT FROM NEW.code
     OR OLD.first_name IS DISTINCT FROM NEW.first_name
     OR OLD.last_name IS DISTINCT FROM NEW.last_name
     OR OLD.phone IS DISTINCT FROM NEW.phone
     OR OLD.department IS DISTINCT FROM NEW.department
     OR OLD.active IS DISTINCT FROM NEW.active
     OR OLD.join_date IS DISTINCT FROM NEW.join_date
     OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION public.worker_masters_sync_erp();

DROP TRIGGER IF EXISTS worker_masters_sync_insert ON public.factory_workers;
CREATE TRIGGER worker_masters_sync_insert
  AFTER INSERT ON public.factory_workers
  FOR EACH ROW EXECUTE FUNCTION public.worker_masters_sync_factory();
DROP TRIGGER IF EXISTS worker_masters_sync_update ON public.factory_workers;
CREATE TRIGGER worker_masters_sync_update
  AFTER UPDATE ON public.factory_workers
  FOR EACH ROW
  WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id
     OR OLD.employee_code IS DISTINCT FROM NEW.employee_code
     OR OLD.full_name IS DISTINCT FROM NEW.full_name
     OR OLD.phone1 IS DISTINCT FROM NEW.phone1
     OR OLD.department IS DISTINCT FROM NEW.department
     OR OLD.active IS DISTINCT FROM NEW.active
     OR OLD.date_joined IS DISTINCT FROM NEW.date_joined)
  EXECUTE FUNCTION public.worker_masters_sync_factory();

-- Backfill: every existing fork row gets its master.
INSERT INTO public.worker_masters AS m
  (company_id, source_kind, erp_employee_id, code, display_name, phone, department, is_active, joined_on, deleted_at, created_at)
SELECT f.company_id, 'erp', f.id,
       f.code,
       COALESCE(f.first_name, '') || ' ' || COALESCE(f.last_name, ''),
       f.phone,
       f.department,
       COALESCE(f.active, true),
       f.join_date,
       f.deleted_at,
       COALESCE(f.created_at, now())
  FROM public.employees f
 WHERE f.company_id IS NOT NULL
ON CONFLICT (erp_employee_id) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  code = EXCLUDED.code,
  display_name = EXCLUDED.display_name,
  phone = EXCLUDED.phone,
  department = EXCLUDED.department,
  is_active = EXCLUDED.is_active,
  joined_on = EXCLUDED.joined_on,
  deleted_at = EXCLUDED.deleted_at,
  updated_at = now()
WHERE (m.company_id, m.code, m.display_name, m.phone, m.department, m.is_active, m.joined_on, m.deleted_at)
   IS DISTINCT FROM
      (EXCLUDED.company_id, EXCLUDED.code, EXCLUDED.display_name, EXCLUDED.phone, EXCLUDED.department, EXCLUDED.is_active, EXCLUDED.joined_on, EXCLUDED.deleted_at);

INSERT INTO public.worker_masters AS m
  (company_id, source_kind, factory_worker_id, code, display_name, phone, department, is_active, joined_on, created_at)
SELECT f.company_id, 'factory', f.id,
       f.employee_code,
       COALESCE(f.full_name, ''),
       f.phone1,
       f.department,
       COALESCE(f.active, true),
       f.date_joined,
       COALESCE(f.created_at, now())
  FROM public.factory_workers f
 WHERE f.company_id IS NOT NULL
ON CONFLICT (factory_worker_id) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  code = EXCLUDED.code,
  display_name = EXCLUDED.display_name,
  phone = EXCLUDED.phone,
  department = EXCLUDED.department,
  is_active = EXCLUDED.is_active,
  joined_on = EXCLUDED.joined_on,
  updated_at = now()
WHERE (m.company_id, m.code, m.display_name, m.phone, m.department, m.is_active, m.joined_on)
   IS DISTINCT FROM
      (EXCLUDED.company_id, EXCLUDED.code, EXCLUDED.display_name, EXCLUDED.phone, EXCLUDED.department, EXCLUDED.is_active, EXCLUDED.joined_on);

-- Company-scope row security in the evaluate-once form of 0097. erp_app gets its
-- grants from the default privileges of 0069.
ALTER TABLE public.worker_masters ENABLE ROW LEVEL SECURITY;
DO $rls$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies
                  WHERE schemaname = 'public' AND tablename = 'worker_masters'
                    AND policyname = 'worker_masters_company_scope_policy') THEN
    CREATE POLICY worker_masters_company_scope_policy ON public.worker_masters
      USING ((SELECT erp_company_scope_maintenance_enabled())
        OR company_id = (SELECT erp_current_company_id())
        OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
      WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
        OR company_id = (SELECT erp_current_company_id())
        OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
  END IF;
END
$rls$;
