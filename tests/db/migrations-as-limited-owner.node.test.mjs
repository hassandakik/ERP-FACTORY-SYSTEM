/**
 * A deploy migrates as the login that owns the tables, which company row security
 * also binds. Every migration from 0135 on runs here as such a login, over data.
 */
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
const MIGRATIONS = path.join(ROOT, "migrations");
const ADMIN_URL = process.env.MIGRATION_TEST_ADMIN_URL;
const FIRST = 135;
const NO_COMPANY = /app.current_company_id is required for tenant data access/;

function migrate(url, directory) {
  const env = { DATABASE_URL: url, MIGRATION_DATABASE_URL: "", ERP_MIGRATIONS_DIR: directory };
  const result = spawnSync(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env, MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS", PGSSLMODE: "disable" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

async function seedCompanies(admin) {
  await admin.query(`INSERT INTO companies (id, code, name, company_type) VALUES
    (1, 'A', 'Trading', 'erp'), (12, 'B', 'Factory', 'factory'),
    (40, 'C', 'Both capital accounts', 'supplier_partner'), (41, 'D', 'One capital account', 'supplier_partner')`);
  await admin.query(`INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type) VALUES
    (40, 'P', 'Partner', 'Equity', 'gc_partner_capital'), (40, 'O', 'Owner', 'Equity', 'gc_owner_capital'),
    (41, 'P', 'Partner', 'Equity', 'gc_partner_capital')`);
}

it(
  "every migration since 0135 runs as a table owner bound by company row security",
  { skip: !ADMIN_URL && "MIGRATION_TEST_ADMIN_URL is required", timeout: 240000 },
  async () => {
    const suffix = process.pid + "_" + Math.random().toString(36).slice(2, 8);
    const [database, owner] = ["limited_" + suffix, "limited_owner_" + suffix];
    const earlier = mkdtempSync(path.join(tmpdir(), "limited-owner-"));
    const admin = new pg.Client({ connectionString: ADMIN_URL, ssl: false });
    const clients = [admin];
    const connect = async (url) => {
      const client = new pg.Client({ connectionString: url.href, ssl: false });
      clients.push(client);
      await client.connect();
      return client;
    };
    await admin.connect();
    try {
      await admin.query(`CREATE ROLE ${owner} LOGIN NOSUPERUSER NOBYPASSRLS CREATEROLE PASSWORD '${suffix}'`);
      await admin.query(`CREATE DATABASE ${database} OWNER ${owner}`);
      const adminUrl = new URL(ADMIN_URL);
      adminUrl.pathname = "/" + database;
      const ownerUrl = new URL(adminUrl.href);
      ownerUrl.username = owner;
      ownerUrl.password = suffix;
      for (const { number, file } of loadMigrations()) {
        if (number < FIRST) copyFileSync(path.join(MIGRATIONS, file), path.join(earlier, file));
      }
      migrate(ownerUrl.href, earlier);
      const everything = await connect(adminUrl);
      await seedCompanies(everything);

      // Without the runner's scope the migration is refused, as it was in production.
      const limited = await connect(ownerUrl);
      await limited.query("BEGIN");
      const rules = readFileSync(path.join(MIGRATIONS, "0135_company_special_rules.sql"), "utf8");
      await assert.rejects(limited.query(rules), NO_COMPANY);
      await limited.query("ROLLBACK");

      migrate(ownerUrl.href, MIGRATIONS);
      const { rows } = await everything.query("SELECT id, special_rules FROM companies ORDER BY id");
      assert.deepEqual(rows, [
        { id: 1, special_rules: { gc_lshi_position: true, linked_shop_rent: true } },
        { id: 12, special_rules: { factory_payroll_history: true, hmd16_waste_codes: true } },
        { id: 40, special_rules: { golden_coast: true } },
        { id: 41, special_rules: {} },
      ]);
      // The scope ends with the migration.
      await assert.rejects(limited.query("SELECT id FROM ledger_accounts"), NO_COMPANY);
    } finally {
      await Promise.all(clients.slice(1).map((client) => client.end()));
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await admin.query(`DROP ROLE IF EXISTS ${owner}`);
      await admin.end();
      rmSync(earlier, { recursive: true, force: true });
    }
  }
);
