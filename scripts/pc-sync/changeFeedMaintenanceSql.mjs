// Full offline mode (Phase A): how the change feed looks after itself.
//
// - pc_sync.install_info: which schema the installed feed was made for, so a
//   deploy can refresh it after a migration and a PC never follows a feed that
//   does not know a new table;
// - pc_sync.clean_up(): removes changes older than any PC still needs. A PC
//   that was away longer copies everything again (pc_sync.cleaned_through()).
import { createHash } from "node:crypto";

const literal = (value) => (value == null ? "NULL" : `'${String(value).replace(/'/g, "''")}'`);

export const FEED_MAINTENANCE_SQL = `
CREATE TABLE IF NOT EXISTS pc_sync.install_info (
  id integer PRIMARY KEY CHECK (id = 1),
  sql_sha256 text NOT NULL,
  schema_version text,
  granted_to text,
  installed_at timestamptz NOT NULL DEFAULT now(),
  -- Highest transaction id whose changes may have been removed.
  cleaned_through xid8
);
REVOKE ALL ON pc_sync.install_info FROM PUBLIC;

-- The newest migration in this database.
CREATE OR REPLACE FUNCTION pc_sync.database_schema_version()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $pc_sync$
DECLARE
  version text;
BEGIN
  IF to_regclass('public.schema_migrations') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT max(id) FROM public.schema_migrations' INTO version;
  RETURN version;
END
$pc_sync$;
REVOKE ALL ON FUNCTION pc_sync.database_schema_version() FROM PUBLIC;

-- What a PC compares with its own schema. While the feed is older than the
-- database it equals no PC's version, so every PC waits.
CREATE OR REPLACE FUNCTION pc_sync.schema_version()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pc_sync
AS $pc_sync$
  SELECT CASE WHEN d.version IS NOT DISTINCT FROM i.schema_version THEN d.version
              ELSE format('%s (feed: %s)', d.version, i.schema_version) END
    FROM (SELECT pc_sync.database_schema_version() AS version) d
    LEFT JOIN pc_sync.install_info i ON i.id = 1
$pc_sync$;
REVOKE ALL ON FUNCTION pc_sync.schema_version() FROM PUBLIC;

CREATE OR REPLACE FUNCTION pc_sync.cleaned_through()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pc_sync
AS $pc_sync$ SELECT cleaned_through::text FROM pc_sync.install_info WHERE id = 1 $pc_sync$;
REVOKE ALL ON FUNCTION pc_sync.cleaned_through() FROM PUBLIC;

-- Removes up to p_limit of the oldest changes made more than p_keep_days ago.
-- The mark moves in the same transaction, so a PC that needed them is told.
CREATE OR REPLACE FUNCTION pc_sync.clean_up(p_keep_days integer, p_limit integer)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pc_sync
AS $pc_sync$
DECLARE
  removed integer;
  newest xid8;
BEGIN
  IF p_keep_days IS NULL OR p_keep_days < 3 THEN
    -- A PC may enter work for 2 days without a sync.
    RAISE EXCEPTION 'PC_SYNC_KEEP_DAYS_TOO_FEW' USING ERRCODE = '22023';
  END IF;
  IF NOT pg_try_advisory_xact_lock(7314003) THEN
    RETURN 0;
  END IF;
  WITH oldest AS (
    SELECT c.seq, c.txid, c.changed_at FROM pc_sync.changes c
     ORDER BY c.seq LIMIT least(greatest(p_limit, 1), 20000)
  ), gone AS (
    DELETE FROM pc_sync.changes c USING oldest o
     WHERE c.seq = o.seq AND o.changed_at < now() - make_interval(days => p_keep_days)
       AND o.txid < pg_snapshot_xmin(pg_current_snapshot())
    RETURNING c.txid
  )
  SELECT count(*)::integer, (SELECT g.txid FROM gone g ORDER BY g.txid DESC LIMIT 1) INTO removed, newest FROM gone;
  UPDATE pc_sync.install_info i SET cleaned_through = newest
   WHERE i.id = 1 AND newest IS NOT NULL AND (i.cleaned_through IS NULL OR i.cleaned_through < newest);
  RETURN removed;
END
$pc_sync$;
REVOKE ALL ON FUNCTION pc_sync.clean_up(integer, integer) FROM PUBLIC;
`;

/** The functions the application role may call; it reaches no table directly. */
const APPLICATION_FUNCTIONS = [
  "watermark()",
  "read_changes(text, text, text, bigint, integer[], integer)",
  "schema_version()",
  "snapshot_tables()",
  "snapshot_page(text, integer[], jsonb, integer)",
  "cleaned_through()",
  "clean_up(integer, integer)",
];

export function renderFeedGrants(grantTo) {
  if (!/^[a-z_][a-z0-9_]*$/.test(grantTo)) throw new Error(`Unsafe application role name: ${grantTo}`);
  return [
    `GRANT USAGE ON SCHEMA pc_sync TO ${grantTo};`,
    ...APPLICATION_FUNCTIONS.map((fn) => `GRANT EXECUTE ON FUNCTION pc_sync.${fn} TO ${grantTo};`),
  ].join("\n");
}

/** Identifies an installation script, to know whether a deploy has anything to refresh. */
export const feedSqlHash = (sql) => createHash("sha256").update(sql).digest("hex");

/** Records which script and schema are installed; keeps the clean-up mark. */
export function renderInstallRecord(sql, grantTo) {
  return `INSERT INTO pc_sync.install_info (id, sql_sha256, schema_version, granted_to)
VALUES (1, ${literal(feedSqlHash(sql))}, pc_sync.database_schema_version(), ${literal(grantTo)})
ON CONFLICT (id) DO UPDATE SET sql_sha256 = EXCLUDED.sql_sha256, schema_version = EXCLUDED.schema_version,
  granted_to = EXCLUDED.granted_to, installed_at = now();`;
}
