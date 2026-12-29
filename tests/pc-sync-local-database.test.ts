/**
 * An app update runs its migrations on the PC's copy. When one cannot run there
 * (the PC holds only some companies' rows), the copy is built again, entries
 * that were not sent yet stay, and nothing is emptied while offline.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { Client } from "pg";
import { pool } from "../server/db";
import { updateLocalDatabase } from "../scripts/pc-sync/local/localDatabase.mjs";
import { prepareLocalDatabase } from "../scripts/pc-sync/local/localStore.mjs";
import { defined } from "@shared/defined";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";

const LOCAL_DB = "pcsync_local_database_test";
const url = databaseUrlFor(defined(process.env.DATABASE_URL, "DATABASE_URL"), LOCAL_DB);
let local: Client;

const build = () => applyMigrations(url);
const failOnce = () => {
  let failed = false;
  return () => {
    if (failed) return build();
    failed = true;
    throw new Error("a migration refused this copy");
  };
};
const counts = async () =>
  (
    await local.query(`SELECT (SELECT count(*)::int FROM public.companies) AS companies,
      (SELECT count(*)::int FROM public.schema_migrations) AS migrations,
      (SELECT count(*)::int FROM pc_local.outbox) AS entries, (SELECT cursor FROM pc_local.state) AS cursor`)
  ).rows[0];

beforeAll(async () => {
  await pool.query(`DROP DATABASE IF EXISTS ${LOCAL_DB} WITH (FORCE)`);
  await pool.query(`CREATE DATABASE ${LOCAL_DB}`);
  await build();
  local = new Client({ connectionString: url });
  await local.connect();
  await prepareLocalDatabase(local, {});
  await local.query("INSERT INTO companies (code, name) VALUES ('COPY', 'A copied company')");
  await local.query("UPDATE pc_local.state SET cursor = 'somewhere', copy_complete = true");
  await local.query(
    `INSERT INTO pc_local.outbox (operation_id, kind, input, user_id, company_id, status)
     VALUES (gen_random_uuid(), 'voucher.journal.v1', '{}', '1', 1, 'pending')`
  );
});

afterAll(async () => {
  await local.end();
  await pool.query(`DROP DATABASE IF EXISTS ${LOCAL_DB} WITH (FORCE)`);
});

it("keeps the copy and reports the problem while the cloud cannot be reached", async () => {
  const before = await counts();
  const offline = { build: failOnce(), online: async () => false };
  await expect(updateLocalDatabase(url, "https://cloud.invalid", offline)).rejects.toThrow("refused this copy");
  expect(await counts()).toEqual(before);
});

it("starts the copy again online and keeps the entries not sent yet", async () => {
  const { migrations } = await counts();
  await updateLocalDatabase(url, "https://cloud.invalid", { build: failOnce(), online: async () => true });
  await prepareLocalDatabase(local, {});
  expect(await counts()).toEqual({ companies: 0, migrations, entries: 1, cursor: null });
  const left = await local.query("SELECT 1 FROM pg_namespace WHERE nspname = 'pc_replaced'");
  expect(left.rowCount).toBe(0);
});
