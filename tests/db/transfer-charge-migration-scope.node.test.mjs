// Regression for Render startup: use the actual pending migration with FORCE RLS
// and a non-superuser, non-BYPASSRLS migration role against disposable data.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "node:test";
import pg from "pg";
import { loadMigrations } from "../../server/schema/migrationRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ADMIN_URL = process.env.MIGRATION_TEST_ADMIN_URL;
const MIGRATION_ID = "0107_cancel_matched_transfer_charges";
const checksum = "deb12e78f5ad81328da46ef67efd240c9f7e1cd5e70037212bffca45f1900b14";

function run(url, directory) {
  const result = spawnSync(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_URL: url,
      MIGRATION_DATABASE_URL: "",
      MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
      PGSSLMODE: "disable",
      ERP_MIGRATIONS_DIR: directory,
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

it(
  "archives only the matched company 1 charge pair through the real scoped runner",
  {
    skip: !ADMIN_URL && "MIGRATION_TEST_ADMIN_URL is required",
    timeout: 120000,
  },
  async () => {
    const suffix = process.pid + "_" + Math.random().toString(36).slice(2, 8);
    const dbName = "sto_scope_" + suffix;
    const role = "sto_owner_" + suffix;
    const password = "fixture_" + suffix;
    const registry = mkdtempSync(path.join(tmpdir(), "sto-scope-"));
    const admin = new pg.Client({ connectionString: ADMIN_URL, ssl: false });
    let db;
    let restricted;
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${dbName}`);
      await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`);
      const adminDbUrl = new URL(ADMIN_URL);
      adminDbUrl.pathname = "/" + dbName;
      for (const migration of loadMigrations()) {
        if (migration.id === MIGRATION_ID || migration.number > 107) break;
        copyFileSync(path.join(ROOT, "migrations", migration.file), path.join(registry, migration.file));
      }
      run(adminDbUrl.href, registry);
      db = new pg.Client({ connectionString: adminDbUrl.href, ssl: false });
      await db.connect();
      await db.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${role};
      GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role};
      GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role};
      ALTER FUNCTION public.protect_stock_transfer_charge_posting() OWNER TO ${role}`);
      // Seed historical, already-posted entries only in this disposable database.
      // All real triggers and policies are restored before executing the migration.
      await db.query(readFileSync(path.join(ROOT, "tests/db/fixtures/transfer-charge-migration-scope.sql"), "utf8"));
      const restrictedUrl = new URL(adminDbUrl.href);
      restrictedUrl.username = role;
      restrictedUrl.password = password;
      restricted = new pg.Client({ connectionString: restrictedUrl.href, ssl: false });
      await restricted.connect();
      const sql = readFileSync(path.join(ROOT, "migrations", MIGRATION_ID + ".sql"), "utf8");
      await restricted.query("BEGIN");
      await assert.rejects(restricted.query(sql), /app.current_company_id is required for tenant data access/);
      await restricted.query("ROLLBACK");
      const before = (await db.query("SELECT * FROM vouchers ORDER BY id")).rows;
      const entriesBefore = (await db.query("SELECT * FROM voucher_entries ORDER BY id")).rows;
      const transferBefore = (await db.query("SELECT * FROM stock_transfer_vouchers ORDER BY id")).rows;
      copyFileSync(path.join(ROOT, "migrations", MIGRATION_ID + ".sql"), path.join(registry, MIGRATION_ID + ".sql"));
      run(restrictedUrl.href, registry);
      const after = (await db.query("SELECT * FROM vouchers ORDER BY id")).rows;
      assert.equal(after.length, before.length);
      for (let i = 0; i < before.length; i++) {
        if ([24083, 24084].includes(before[i].id)) {
          assert.equal(after[i].optional, true);
          assert.ok(after[i].deleted_at);
          assert.equal(after[i].deleted_by, "migration-0107");
          assert.equal(after[i].updated_by, "migration-0107");
          assert.deepEqual(
            {
              ...after[i],
              optional: false,
              deleted_at: null,
              deleted_by: before[i].deleted_by,
              updated_by: before[i].updated_by,
            },
            before[i]
          );
        } else {
          assert.deepEqual(after[i], before[i]);
        }
      }
      assert.deepEqual((await db.query("SELECT * FROM voucher_entries ORDER BY id")).rows, entriesBefore);
      assert.deepEqual((await db.query("SELECT * FROM stock_transfer_vouchers ORDER BY id")).rows, transferBefore);
      const audit = (
        await db.query("SELECT company_id, changes FROM audit_log WHERE action='archive-matched-charge-pair'")
      ).rows;
      assert.equal(audit.length, 1);
      assert.equal(audit[0].company_id, 1);
      assert.equal(audit[0].changes.posted, 24083);
      assert.equal(audit[0].changes.returned, 24084);
      const book = (
        await db.query(`SELECT sum(e.debit_amount-e.credit_amount)::text AS balance
      FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
      WHERE e.company_id=1 AND e.ledger_account_id=5000 AND v.deleted_at IS NULL AND NOT v.optional`)
      ).rows;
      assert.equal(book[0].balance, "900.00");
      assert.equal(
        (await db.query("SELECT checksum FROM schema_migrations WHERE id=$1", [MIGRATION_ID])).rows[0].checksum,
        checksum
      );
      run(restrictedUrl.href, registry);
      assert.equal(
        (await db.query("SELECT count(*)::int AS n FROM audit_log WHERE action='archive-matched-charge-pair'")).rows[0]
          .n,
        1
      );
      // Unscoped access remains fail-closed following the transaction.
      await assert.rejects(
        restricted.query("SELECT id FROM vouchers"),
        /app.current_company_id is required for tenant data access/
      );
    } finally {
      await restricted?.end();
      await db?.end();
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.query(`DROP ROLE IF EXISTS ${role}`);
      await admin.end();
      rmSync(registry, { recursive: true, force: true });
    }
  }
);
