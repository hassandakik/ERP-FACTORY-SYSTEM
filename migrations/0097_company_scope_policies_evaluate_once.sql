-- Company-scope row security: evaluate the session scope once per query.
--
-- Every tenant policy called erp_company_scope_matches(column), a PL/pgSQL
-- function that PostgreSQL cannot inline. It ran once per row, and each call
-- ran erp_company_scope_maintenance_enabled() and erp_current_company_id()
-- (and erp_authorized_company_ids() for rows of another company) again. A
-- balance query over 20 000 voucher lines made well over 60 000 PL/pgSQL calls
-- through the policies of vouchers, voucher_entries, ledger_accounts and
-- customers alone.
--
-- Each call is replaced by the function's own body, with each scope function
-- wrapped in a scalar subquery so PostgreSQL computes it once per query
-- (an InitPlan) instead of once per row:
--
--   erp_company_scope_matches(c)
--   =>  ((SELECT erp_company_scope_maintenance_enabled())
--         OR c = (SELECT erp_current_company_id())
--         OR c = ANY ((SELECT erp_authorized_company_ids())::integer[]))
--
-- Same rows, same errors, same order of evaluation: maintenance is checked
-- first, the current company is required (and validated) only when
-- maintenance is off, and the authorized list is read only for a row of
-- another company. A NULL company matches nothing, as before. Row security
-- stays enabled and forced on every table; no policy is added or removed,
-- and the functions themselves are unchanged (code outside the policies
-- still calls erp_company_scope_matches).
--
-- ALTER POLICY locks each table briefly. lock_timeout makes a busy table fail
-- this migration (rolled back as a whole) instead of queueing requests.
SET LOCAL lock_timeout = '10s';

DO $migration$
DECLARE
  pattern constant text := 'erp_company_scope_matches\(((\([a-z_]+\)::integer)|[a-z_]+)\)';
  replacement constant text :=
    '((SELECT erp_company_scope_maintenance_enabled()) OR \1 = (SELECT erp_current_company_id()) OR \1 = ANY ((SELECT erp_authorized_company_ids())::integer[]))';
  policy record;
  rewritten_using text;
  rewritten_check text;
  remaining integer;
BEGIN
  FOR policy IN
    SELECT schemaname, tablename, policyname, qual, with_check
      FROM pg_catalog.pg_policies
     WHERE schemaname = 'public'
       AND (coalesce(qual, '') LIKE '%erp_company_scope_matches(%'
         OR coalesce(with_check, '') LIKE '%erp_company_scope_matches(%')
     ORDER BY tablename, policyname
  LOOP
    rewritten_using := regexp_replace(policy.qual, pattern, replacement, 'g');
    rewritten_check := regexp_replace(policy.with_check, pattern, replacement, 'g');
    IF policy.qual IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)', policy.policyname, policy.schemaname, policy.tablename, rewritten_using);
    END IF;
    IF policy.with_check IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I WITH CHECK (%s)', policy.policyname, policy.schemaname, policy.tablename, rewritten_check);
    END IF;
  END LOOP;

  SELECT count(*) INTO remaining
    FROM pg_catalog.pg_policies
   WHERE coalesce(qual, '') || ' ' || coalesce(with_check, '') LIKE '%erp_company_scope_matches(%';
  IF remaining <> 0 THEN
    RAISE EXCEPTION 'company scope policy rewrite left % policies calling erp_company_scope_matches', remaining;
  END IF;
END
$migration$;
