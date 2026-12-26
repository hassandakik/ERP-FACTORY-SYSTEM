-- One product master over the ERP and Factory product forks (audit item 4.4,
-- docs/engineering/single-masters.md), the same shape as worker_masters (0113).
--
-- ERP companies keep products in `stock_items`; Factory companies keep them in
-- `factory_bale_products`. Both stay the tables the application writes.
-- `product_masters` holds one row per fork row with the identity fields both
-- share and a link back to exactly one fork row. unit_kind says what one unit
-- of the row is: an ERP stock item in its own unit, or one Factory bale.
-- Quantities, costs, weights, groups and labels stay on the forks.
-- bale_products, the ERP bale list, is still written by /api/bale-products and
-- has no master yet.
--
-- The triggers must never make a write fail that succeeds without them:
--   - they run as the table owner (SECURITY DEFINER, closed to PUBLIC), so a
--     role that may write the fork needs no grant on the master, and row
--     security on the master (ENABLE, not FORCE) does not bind them. The fork's
--     own policy has already accepted the row;
--   - text columns have no length limit, empty columns become '' or a default,
--     and a row without a company is skipped;
--   - a fork row whose id is changed takes its master along (ON UPDATE CASCADE);
--   - an UPDATE that changes none of the shared columns (costs, weights, groups)
--     does not call the function at all.
--
-- Lock and scope: the forks are locked against writes (not reads) from CREATE
-- TABLE to commit, about a second for tens of thousands of rows. lock_timeout
-- makes a busy table fail this migration (rolled back as a whole) instead of
-- queueing requests. The maintenance scope, which ends with the transaction,
-- lets the backfill read every company: stock_items forces row security on its
-- owner too.
--
-- Idempotent: IF NOT EXISTS / OR REPLACE throughout; the backfill inserts what
-- is missing and refreshes only rows that differ.
SET LOCAL lock_timeout = '10s';
SELECT set_config('app.company_scope_maintenance', 'on', true);

CREATE TABLE IF NOT EXISTS public.product_masters (
    id serial PRIMARY KEY,
    company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
    source_kind varchar(10) NOT NULL,
    unit_kind varchar(10) NOT NULL,
    stock_item_id integer REFERENCES public.stock_items(id) ON DELETE CASCADE ON UPDATE CASCADE,
    factory_bale_product_id integer REFERENCES public.factory_bale_products(id) ON DELETE CASCADE ON UPDATE CASCADE,
    code text,
    article_code text,
    name text NOT NULL,
    name_ar text,
    name_fr text,
    selling_price numeric(20,2),
    is_active boolean DEFAULT true NOT NULL,
    deleted_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_masters_stock_item_unique UNIQUE (stock_item_id),
    CONSTRAINT product_masters_factory_bale_product_unique UNIQUE (factory_bale_product_id),
    CONSTRAINT product_masters_one_fork CHECK (
      (source_kind = 'erp' AND unit_kind = 'item' AND stock_item_id IS NOT NULL AND factory_bale_product_id IS NULL)
      OR (source_kind = 'factory' AND unit_kind = 'bale' AND factory_bale_product_id IS NOT NULL AND stock_item_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS product_masters_company_idx ON public.product_masters (company_id);

COMMENT ON TABLE public.product_masters IS
  'One row per product of either fork (stock_items / factory_bale_products); kept in sync by triggers. docs/engineering/single-masters.md';

CREATE OR REPLACE FUNCTION public.product_masters_sync_erp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.product_masters
    (company_id, source_kind, stock_item_id, unit_kind, code, name, selling_price, is_active, deleted_at, created_at)
  VALUES
    (NEW.company_id, 'erp', NEW.id,
     'item',
     NEW.code,
     COALESCE(NEW.name, ''),
     NEW.selling_price,
     COALESCE(NEW.active, true),
     NEW.deleted_at,
     COALESCE(NEW.created_at, now()))
  ON CONFLICT (stock_item_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    code = EXCLUDED.code,
    name = EXCLUDED.name,
    selling_price = EXCLUDED.selling_price,
    is_active = EXCLUDED.is_active,
    deleted_at = EXCLUDED.deleted_at,
    updated_at = now();
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.product_masters_sync_erp() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.product_masters_sync_factory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
BEGIN
  IF NEW.company_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.product_masters
    (company_id, source_kind, factory_bale_product_id, unit_kind, code, article_code, name, name_ar, name_fr, selling_price, is_active, deleted_at, created_at)
  VALUES
    (NEW.company_id, 'factory', NEW.id,
     'bale',
     NEW.code,
     NEW.article_code,
     COALESCE(NEW.name, ''),
     NEW.name_ar,
     NEW.name_fr,
     NEW.selling_price,
     COALESCE(NEW.active, true),
     NEW.deleted_at,
     COALESCE(NEW.created_at, now()))
  ON CONFLICT (factory_bale_product_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    code = EXCLUDED.code,
    article_code = EXCLUDED.article_code,
    name = EXCLUDED.name,
    name_ar = EXCLUDED.name_ar,
    name_fr = EXCLUDED.name_fr,
    selling_price = EXCLUDED.selling_price,
    is_active = EXCLUDED.is_active,
    deleted_at = EXCLUDED.deleted_at,
    updated_at = now();
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.product_masters_sync_factory() FROM PUBLIC;

DROP TRIGGER IF EXISTS product_masters_sync_insert ON public.stock_items;
CREATE TRIGGER product_masters_sync_insert
  AFTER INSERT ON public.stock_items
  FOR EACH ROW EXECUTE FUNCTION public.product_masters_sync_erp();
DROP TRIGGER IF EXISTS product_masters_sync_update ON public.stock_items;
CREATE TRIGGER product_masters_sync_update
  AFTER UPDATE ON public.stock_items
  FOR EACH ROW
  WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id
     OR OLD.code IS DISTINCT FROM NEW.code
     OR OLD.name IS DISTINCT FROM NEW.name
     OR OLD.selling_price IS DISTINCT FROM NEW.selling_price
     OR OLD.active IS DISTINCT FROM NEW.active
     OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION public.product_masters_sync_erp();

DROP TRIGGER IF EXISTS product_masters_sync_insert ON public.factory_bale_products;
CREATE TRIGGER product_masters_sync_insert
  AFTER INSERT ON public.factory_bale_products
  FOR EACH ROW EXECUTE FUNCTION public.product_masters_sync_factory();
DROP TRIGGER IF EXISTS product_masters_sync_update ON public.factory_bale_products;
CREATE TRIGGER product_masters_sync_update
  AFTER UPDATE ON public.factory_bale_products
  FOR EACH ROW
  WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id
     OR OLD.code IS DISTINCT FROM NEW.code
     OR OLD.article_code IS DISTINCT FROM NEW.article_code
     OR OLD.name IS DISTINCT FROM NEW.name
     OR OLD.name_ar IS DISTINCT FROM NEW.name_ar
     OR OLD.name_fr IS DISTINCT FROM NEW.name_fr
     OR OLD.selling_price IS DISTINCT FROM NEW.selling_price
     OR OLD.active IS DISTINCT FROM NEW.active
     OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION public.product_masters_sync_factory();

-- Backfill: every existing fork row gets its master.
INSERT INTO public.product_masters AS m
  (company_id, source_kind, stock_item_id, unit_kind, code, name, selling_price, is_active, deleted_at, created_at)
SELECT f.company_id, 'erp', f.id,
       'item',
       f.code,
       COALESCE(f.name, ''),
       f.selling_price,
       COALESCE(f.active, true),
       f.deleted_at,
       COALESCE(f.created_at, now())
  FROM public.stock_items f
 WHERE f.company_id IS NOT NULL
ON CONFLICT (stock_item_id) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  code = EXCLUDED.code,
  name = EXCLUDED.name,
  selling_price = EXCLUDED.selling_price,
  is_active = EXCLUDED.is_active,
  deleted_at = EXCLUDED.deleted_at,
  updated_at = now()
WHERE (m.company_id, m.code, m.name, m.selling_price, m.is_active, m.deleted_at)
   IS DISTINCT FROM
      (EXCLUDED.company_id, EXCLUDED.code, EXCLUDED.name, EXCLUDED.selling_price, EXCLUDED.is_active, EXCLUDED.deleted_at);

INSERT INTO public.product_masters AS m
  (company_id, source_kind, factory_bale_product_id, unit_kind, code, article_code, name, name_ar, name_fr, selling_price, is_active, deleted_at, created_at)
SELECT f.company_id, 'factory', f.id,
       'bale',
       f.code,
       f.article_code,
       COALESCE(f.name, ''),
       f.name_ar,
       f.name_fr,
       f.selling_price,
       COALESCE(f.active, true),
       f.deleted_at,
       COALESCE(f.created_at, now())
  FROM public.factory_bale_products f
 WHERE f.company_id IS NOT NULL
ON CONFLICT (factory_bale_product_id) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  code = EXCLUDED.code,
  article_code = EXCLUDED.article_code,
  name = EXCLUDED.name,
  name_ar = EXCLUDED.name_ar,
  name_fr = EXCLUDED.name_fr,
  selling_price = EXCLUDED.selling_price,
  is_active = EXCLUDED.is_active,
  deleted_at = EXCLUDED.deleted_at,
  updated_at = now()
WHERE (m.company_id, m.code, m.article_code, m.name, m.name_ar, m.name_fr, m.selling_price, m.is_active, m.deleted_at)
   IS DISTINCT FROM
      (EXCLUDED.company_id, EXCLUDED.code, EXCLUDED.article_code, EXCLUDED.name, EXCLUDED.name_ar, EXCLUDED.name_fr, EXCLUDED.selling_price, EXCLUDED.is_active, EXCLUDED.deleted_at);

-- Company-scope row security in the evaluate-once form of 0097. erp_app gets its
-- grants from the default privileges of 0069.
ALTER TABLE public.product_masters ENABLE ROW LEVEL SECURITY;
DO $rls$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies
                  WHERE schemaname = 'public' AND tablename = 'product_masters'
                    AND policyname = 'product_masters_company_scope_policy') THEN
    CREATE POLICY product_masters_company_scope_policy ON public.product_masters
      USING ((SELECT erp_company_scope_maintenance_enabled())
        OR company_id = (SELECT erp_current_company_id())
        OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
      WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
        OR company_id = (SELECT erp_current_company_id())
        OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
  END IF;
END
$rls$;
