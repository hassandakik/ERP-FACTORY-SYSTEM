/**
 * Full offline mode (Phase E) test helper: a PC's local database holding one
 * company's copy of the cloud, as the sync process would leave it. A disposable
 * database is built from migrations/, one company's rows (and the shared
 * reference tables) are copied from the test database, and the PC bookkeeping
 * (pc_local schema, local id blocks, write capture, a fresh completed sync) is
 * installed. Only for tests: the real copy goes through the change feed.
 */
import { Client, type PoolClient } from "pg";
import { pool } from "../../server/db";
import { loadPcSyncPolicy } from "../../server/offline/pcSync/tablePolicy.mjs";
import { installLocalWriteCapture, prepareLocalDatabase } from "../../scripts/pc-sync/local/localStore.mjs";
import { applyMigrations, databaseUrlFor } from "./migrateDisposableDatabase.mjs";

export interface PcLocalCopy {
  admin: Client;
  local: Client;
  name: string;
  /** A connection to the PC database shaped like a pool lease (release() is a no-op). */
  lease(): Promise<PoolClient>;
  close(): Promise<void>;
}

const SHARED_TABLE_ROW_LIMIT = 5000;

export async function createPcLocalCompanyCopy(
  name: string,
  companyId: number,
  userIds: string[]
): Promise<PcLocalCopy> {
  const admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  const url = databaseUrlFor(process.env.DATABASE_URL!, name);
  applyMigrations(url);
  const local = new Client({ connectionString: url, ssl: false });
  await local.connect();

  const tables = (
    await local.query(
      `SELECT c.relname AS name,
              EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'company_id' AND NOT a.attisdropped) AS scoped
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        WHERE c.relkind = 'r' AND c.relname <> 'schema_migrations'
        ORDER BY c.relname`
    )
  ).rows as Array<{ name: string; scoped: boolean }>;

  await local.query("SET session_replication_role = replica");
  for (const table of tables) {
    const columns = (
      await local.query(
        `SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum) AS cols
           FROM pg_attribute a
          WHERE a.attrelid = format('public.%I', $1::text)::regclass AND a.attnum > 0 AND NOT a.attisdropped
            AND a.attgenerated = ''`,
        [table.name]
      )
    ).rows[0]?.cols as string | null;
    if (!columns) continue;
    let rows: unknown;
    if (table.name === "companies") {
      rows = (
        await pool.query("SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') AS r FROM companies t WHERE id = $1", [
          companyId,
        ])
      ).rows[0].r;
    } else if (table.name === "users") {
      rows = (
        await pool.query("SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') AS r FROM users t WHERE id = ANY($1)", [
          userIds,
        ])
      ).rows[0].r;
    } else if (table.scoped) {
      rows = (
        await pool.query(
          `SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') AS r FROM public.${JSON.stringify(table.name)} t WHERE company_id = $1`,
          [companyId]
        )
      ).rows[0].r;
    } else {
      const count = Number(
        (await pool.query(`SELECT count(*)::int AS n FROM public.${JSON.stringify(table.name)}`)).rows[0].n
      );
      if (count === 0 || count > SHARED_TABLE_ROW_LIMIT) continue;
      rows = (
        await pool.query(
          `SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') AS r FROM public.${JSON.stringify(table.name)} t`
        )
      ).rows[0].r;
    }
    if (!Array.isArray(rows) || rows.length === 0) continue;
    await local.query(
      `INSERT INTO public.${JSON.stringify(table.name)} (${columns}) OVERRIDING SYSTEM VALUE
       SELECT ${columns} FROM jsonb_populate_recordset(NULL::public.${JSON.stringify(table.name)}, $1::jsonb)
       ON CONFLICT DO NOTHING`,
      [JSON.stringify(rows)]
    );
  }
  await local.query("SET session_replication_role = DEFAULT");

  const policy = loadPcSyncPolicy();
  const excluded = (table: string) =>
    Object.prototype.hasOwnProperty.call(policy.excluded ?? {}, table) ||
    Object.keys(policy.excludedPrefixes ?? {}).some((prefix) => table.startsWith(prefix));
  await prepareLocalDatabase(local, policy.redact ?? {});
  await local.query("UPDATE pc_local.state SET copy_complete = true, last_sync_at = now() WHERE id = 1");
  // The PC captures writes to the tables it syncs (as the real copy does).
  await installLocalWriteCapture(
    local,
    tables.map((table) => table.name).filter((table) => !excluded(table))
  );

  return {
    admin,
    local,
    name,
    async lease() {
      return new Proxy(local, {
        get(target, property) {
          if (property === "release") return () => undefined;
          const value = Reflect.get(target, property, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }) as unknown as PoolClient;
    },
    async close() {
      await local.end().catch(() => undefined);
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => undefined);
      await admin.end().catch(() => undefined);
    },
  };
}
