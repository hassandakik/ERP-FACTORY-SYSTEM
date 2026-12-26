-- Maintenance work no longer fails when it waits for another session's update.
--
-- Since 0097 every company-scope policy reads the session scope through
-- sub-selects that PostgreSQL normally runs only when needed: with the
-- maintenance scope on, (SELECT erp_current_company_id()) is never reached.
-- When a statement waits for a row another session is updating, PostgreSQL
-- checks the new version of the row again after that session commits, and for
-- that check it runs every sub-select of the query first. The company lookup
-- then raised "app.current_company_id is required for tenant data access"
-- although the maintenance scope needs no company.
--
-- With the maintenance scope on and no company set, the lookup now returns
-- NULL. This grants nothing:
--   - outside the maintenance scope a missing company still raises, and a
--     malformed or non-positive one raises in every scope, as before;
--   - the lookup is used only by the policies and erp_company_scope_matches().
--     Both allow a row when maintenance is on before they look at the company,
--     and a comparison with NULL never allows a row;
--   - who may turn the maintenance scope on is unchanged.
--
-- Only the function body changes: no policy, table or permission, and no table
-- lock.
CREATE OR REPLACE FUNCTION public.erp_current_company_id() RETURNS integer
    LANGUAGE plpgsql STABLE
    AS $function$
DECLARE
  raw_company_id text;
  parsed_company_id integer;
BEGIN
  raw_company_id := current_setting('app.current_company_id', true);
  IF raw_company_id IS NULL OR btrim(raw_company_id) = '' THEN
    IF public.erp_company_scope_maintenance_enabled() THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'app.current_company_id is required for tenant data access';
  END IF;

  -- Deliberately allow PostgreSQL to raise on malformed or overflowing input.
  -- Returning NULL would make an invalid tenant assertion indistinguishable
  -- from an omitted tenant identity.
  parsed_company_id := raw_company_id::integer;
  IF parsed_company_id <= 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'app.current_company_id must be a positive integer';
  END IF;
  RETURN parsed_company_id;
END
$function$;
