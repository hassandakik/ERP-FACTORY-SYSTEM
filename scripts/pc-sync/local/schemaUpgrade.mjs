// Full offline mode (Phase A3): a PC's copy after the app and the cloud moved
// to a new database schema.
//
// The app's migrations already ran on the PC's database. Rows the migrations
// changed in the cloud are in the change feed like any other save, so only the
// tables that are new or have different columns are copied again; the others
// carry on where they were.
import { inApplyTransaction, installLocalWriteCapture } from "./localStore.mjs";

/** table -> its columns and their types, for the synced tables. */
async function readShapes(local, tables) {
  const { rows } = await local.query(
    `SELECT c.relname AS table_name,
            md5(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ',' ORDER BY a.attname)) AS shape
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      WHERE c.relname = ANY ($1::text[]) GROUP BY c.relname`,
    [tables]
  );
  return new Map(rows.map((row) => [row.table_name, row.shape]));
}

/** Remembers what the copied tables look like, to compare after the next update. */
export async function saveShapes(local, tables) {
  const shapes = await readShapes(local, tables);
  await local.query("DELETE FROM pc_local.table_shapes");
  await local.query(
    "INSERT INTO pc_local.table_shapes (table_name, shape) SELECT * FROM unnest($1::text[], $2::text[])",
    [[...shapes.keys()], [...shapes.values()]]
  );
}

/**
 * Carries the copy over to the new schema. Returns the tables to copy again, or
 * null when the copy does not say what its tables looked like: copy everything.
 * @param {{ tables: string[] }} state the copy, made with the old schema
 * @param {{ tables: string[], schemaVersion: string, watermark: string }} start the cloud's answer
 */
export async function continueOnNewSchema(local, state, start) {
  const { rows } = await local.query("SELECT table_name, shape FROM pc_local.table_shapes");
  if (!rows.length || !start.watermark) return null;
  const before = new Map(rows.map((row) => [row.table_name, row.shape]));
  const now = await readShapes(local, start.tables);
  const known = new Set(state.tables);
  const again = start.tables.filter((table) => !known.has(table) || before.get(table) !== now.get(table));
  await inApplyTransaction(local, async () => {
    for (const table of again) await local.query("SELECT pc_local.clear_table($1)", [table]);
    await local.query("DELETE FROM pc_local.local_writes WHERE table_name = ANY ($1::text[])", [again]);
    await local.query("DELETE FROM pc_local.copy_progress WHERE NOT table_name = ANY ($1::text[])", [start.tables]);
    await local.query(
      `INSERT INTO pc_local.copy_progress (table_name, from_txid) SELECT unnest($1::text[]), $2
       ON CONFLICT (table_name) DO UPDATE SET after = NULL, done = false, from_txid = EXCLUDED.from_txid`,
      [again, start.watermark]
    );
    await local.query(
      "UPDATE pc_local.state SET schema_version = $1, tables = $2, copy_complete = false, updated_at = now() WHERE id = 1",
      [start.schemaVersion, start.tables]
    );
    await saveShapes(local, start.tables);
  });
  await installLocalWriteCapture(local, start.tables);
  return again;
}

/** table -> transaction id below which its feed changes are already in its copy. */
export async function readCopiedFrom(local) {
  const { rows } = await local.query(
    "SELECT table_name, from_txid FROM pc_local.copy_progress WHERE from_txid IS NOT NULL"
  );
  return new Map(rows.map((row) => [row.table_name, BigInt(row.from_txid)]));
}

/**
 * Last resort when a migration cannot run on a PC (it holds only some
 * companies' rows): empties the ERP tables so the migrations build them from
 * the start and the cloud's rows are copied again. Entries not yet sent are in
 * pc_local and stay. Returns false when this database never held a copy.
 */
export async function emptyForRebuild(local) {
  const { rows } = await local.query(
    "SELECT to_regclass('pc_local.state') IS NOT NULL AND to_regclass('public.schema_migrations') IS NOT NULL AS held"
  );
  if (!rows[0].held) return false;
  await dropReplacedCopy(local);
  await local.query("BEGIN");
  try {
    // Set aside, not dropped: dropping every table at once needs too many locks.
    await local.query("ALTER SCHEMA public RENAME TO pc_replaced");
    await local.query("CREATE SCHEMA public");
    const { rows: extensions } = await local.query(
      "SELECT format('ALTER EXTENSION %I SET SCHEMA public', extname) AS sql FROM pg_extension WHERE extnamespace = 'pc_replaced'::regnamespace"
    );
    for (const { sql } of extensions) await local.query(sql);
    // The (empty) migration history tells the migration runner this is its own database.
    await local.query("ALTER TABLE pc_replaced.schema_migrations SET SCHEMA public");
    await local.query("TRUNCATE public.schema_migrations, pc_local.local_writes, pc_local.applied, pc_local.copy_progress");
    await local.query(
      `UPDATE pc_local.state SET cursor = NULL, schema_version = NULL, tables = '{}', copy_complete = false,
              last_sync_at = NULL WHERE id = 1`
    );
    await local.query("COMMIT");
  } catch (error) {
    await local.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
  await dropReplacedCopy(local);
  return true;
}

/** Removes a set-aside copy table by table; continues where an earlier start stopped. */
async function dropReplacedCopy(local) {
  const { rows } = await local.query(
    `SELECT format('DROP TABLE IF EXISTS pc_replaced.%I CASCADE', tablename) AS sql FROM pg_tables WHERE schemaname = 'pc_replaced'`
  );
  for (const { sql } of rows) await local.query(sql);
  await local.query("DROP SCHEMA IF EXISTS pc_replaced CASCADE");
}
