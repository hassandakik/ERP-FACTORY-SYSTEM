/**
 * A backup restored with --no-acl leaves functions open to PUBLIC that the
 * schema closes, and the startup schema gate refuses such a database.
 * scripts/restore-function-permissions.mjs puts the permissions back.
 *
 * Needs a DISPOSABLE PostgreSQL server:
 * MIGRATION_TEST_ADMIN_URL=postgresql://postgres:postgres@localhost:5432/postgres
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";

import { verifyStartupSchema } from "../../server/schema/startupSchemaGate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ADMIN_URL = process.env.MIGRATION_TEST_ADMIN_URL;
const skip = ADMIN_URL ? false : "MIGRATION_TEST_ADMIN_URL not set (disposable PostgreSQL required)";
process.env.PGSSLMODE ??= "disable";

const DATABASE = "erp_restored_permissions_test";
const CLOSED_FUNCTIONS = ["factory_edge_operator_decide_conflict", "factory_edge_operator_sync_control"];

function databaseUrl() {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${DATABASE}`;
  return url.toString();
}

async function query(connectionString, sql) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

function run(script, args, env) {
  const result = spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

const dropDatabase = () => query(ADMIN_URL, "DROP DATABASE IF EXISTS erp_restored_permissions_test WITH (FORCE)");

const restorePermissions = () =>
  run("scripts/restore-function-permissions.mjs", [], { RESTORE_DATABASE_URL: databaseUrl() });

describe("function permissions after a restore", { skip }, () => {
  before(async () => {
    await dropDatabase();
    await query(ADMIN_URL, "CREATE DATABASE erp_restored_permissions_test");
    const applied = run("scripts/db/migrate.mjs", ["apply"], {
      DATABASE_URL: databaseUrl(),
      MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
    });
    assert.equal(applied.status, 0, applied.out);
  });
  after(dropDatabase);

  it("lets the ERP start again on a database restored without its permissions", async () => {
    // What pg_restore --no-acl leaves behind: PostgreSQL's default of PUBLIC EXECUTE.
    for (const name of CLOSED_FUNCTIONS) {
      await query(databaseUrl(), `GRANT EXECUTE ON FUNCTION public.${name} TO PUBLIC`);
    }
    await assert.rejects(verifyStartupSchema({ connectionString: databaseUrl() }), /factory_edge_operator/);

    const result = restorePermissions();
    assert.equal(result.status, 0, result.out);
    for (const name of CLOSED_FUNCTIONS) assert.match(result.out, new RegExp(name));

    assert.equal((await verifyStartupSchema({ connectionString: databaseUrl() })).ok, true);
  });

  it("changes nothing on a database that is already right", () => {
    const result = restorePermissions();
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(JSON.parse(result.out), { ok: true, revokedPublicExecute: [] });
  });
});
