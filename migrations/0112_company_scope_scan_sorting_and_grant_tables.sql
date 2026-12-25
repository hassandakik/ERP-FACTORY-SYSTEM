-- Company-scope row security for five more tables.
--
-- 0068 deferred these for a reason that a check of every server read and
-- write path has since settled (docs/engineering/database-runtime-role.md):
--   - bale_product_categories, pressing_batches: company_id is nullable, but
--     every query filters on one company and every insert names it, so a row
--     without a company is already unreachable and needs no shared-row rule;
--   - sp_permission_grants: read and written only by the Supplier Partner
--     module, after the request is bound to its company;
--   - factory_daily_bale_scans, factory_ground_scan_items: company_id is text.
--     The scope is compared as text, so the column and its indexes stay as
--     they are.
--
-- Same policy as every tenant table, in the evaluate-once form of 0097.
-- ENABLE, not FORCE: the table owner (today's application connection) is
-- unaffected; the policies bind the restricted runtime role of 0069.
--
-- No row is read or rewritten. Each statement needs a brief table lock;
-- lock_timeout makes a busy table fail this migration (rolled back as a whole)
-- instead of queueing requests.
SET LOCAL lock_timeout = '10s';

DO $migration$
DECLARE
  target record;
  expression text;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('bale_product_categories', 'integer'),
      ('pressing_batches', 'integer'),
      ('sp_permission_grants', 'integer'),
      ('factory_daily_bale_scans', 'text'),
      ('factory_ground_scan_items', 'text')
    ) AS v(table_name, company_type)
  LOOP
    expression := format(
      '((SELECT erp_company_scope_maintenance_enabled())'
      || ' OR company_id = ((SELECT erp_current_company_id())::%1$s)'
      || ' OR company_id = ANY ((SELECT erp_authorized_company_ids())::%1$s[]))',
      target.company_type);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.table_name);
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies p
                    WHERE p.schemaname = 'public' AND p.tablename = target.table_name
                      AND p.policyname = target.table_name || '_company_scope_policy') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                     target.table_name || '_company_scope_policy', target.table_name, expression, expression);
    END IF;
  END LOOP;
END
$migration$;
