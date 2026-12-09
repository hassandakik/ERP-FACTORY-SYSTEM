-- Prepare a least-privilege runtime role, separate from the migration owner
-- (audit SEC-10, plan item 3.12).
--
-- erp_app is NOLOGIN: it only carries privileges. The owner creates a LOGIN
-- user that is a member of it (password from the secret manager, never in
-- source control) and points the application's DATABASE_URL at that user,
-- while MIGRATION_DATABASE_URL keeps the owner for `scripts/db/migrate.mjs`.
-- Steps: docs/engineering/database-runtime-role.md. Until that switch nothing
-- changes: the application keeps connecting as the owner.
--
-- erp_app may read and write rows and use sequences. It owns nothing, cannot
-- run DDL, is not a superuser and does not bypass row security, so every
-- company-scope policy (FORCE'd or merely ENABLE'd, see 0063) applies to it.
-- It can read the migration history (the startup schema gate does) but not
-- change it.
--
-- Idempotent. Creating a role needs CREATEROLE: on a host where the
-- migration user lacks it, the role is left for a DBA to create (the
-- document gives the statement) and this migration only grants what it can,
-- so a deploy never fails here. Re-running the grants is harmless: run
-- `GRANT ... TO erp_app` again from the document after a DBA creates it.

DO $runtime_role$
DECLARE
  can_create_role boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    SELECT rolsuper OR rolcreaterole INTO can_create_role FROM pg_roles WHERE rolname = current_user;
    IF can_create_role THEN
      CREATE ROLE erp_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    ELSE
      RAISE NOTICE 'erp_app role not created: % lacks CREATEROLE; see docs/engineering/database-runtime-role.md',
        current_user;
      RETURN;
    END IF;
  END IF;

  -- A pre-existing erp_app must not have been given a way around row security.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app' AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'erp_app exists with SUPERUSER or BYPASSRLS; it must be a restricted role';
  END IF;

  EXECUTE format('GRANT CONNECT ON DATABASE %I TO erp_app', current_database());
  GRANT USAGE ON SCHEMA public TO erp_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
  GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO erp_app;
  -- Tables and sequences created by later migrations (run by this owner).
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO erp_app;

  -- The migration history is written by the migration runner only.
  REVOKE INSERT, UPDATE, DELETE ON public.schema_migrations FROM erp_app;
END
$runtime_role$;
