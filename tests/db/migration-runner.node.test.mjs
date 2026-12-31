/**
 * Migration runner and schema-authority tests.
 *
 * The registry tests that need no database are in migration-registry.node.test.mjs.
 * These PostgreSQL tests need a DISPOSABLE server:
 * MIGRATION_TEST_ADMIN_URL=postgresql://postgres:postgres@localhost:5432/postgres
 * Each test creates and drops its own uniquely named databases; nothing else on
 * the server is touched. Never point this at a production server.
 *
 *   node --test tests/db/migration-runner.node.test.mjs
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it, before, after } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";

import { SCHEMA_MANIFEST, loadMigrations } from "../../server/schema/migrationRegistry.mjs";
import { takeCatalogSnapshot } from "../../server/schema/schemaCatalog.mjs";
import { RESTRICTED_LOGIN, switchToRestrictedLogin } from "../../server/schema/restrictedLogin.mjs";
import { readRuntimeRolePosture } from "../../server/schema/runtimeRolePosture.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RUNNER = path.join(ROOT, "scripts/db/migrate.mjs");
const ADMIN_URL = process.env.MIGRATION_TEST_ADMIN_URL;
const pgSkip = ADMIN_URL ? false : "MIGRATION_TEST_ADMIN_URL not set (disposable PostgreSQL required)";
// The disposable test server is local; in-process clients use the same TLS policy as the CLI runs.
process.env.PGSSLMODE ??= "disable";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dbUrl(name) {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

const created = new Set();
async function createDatabase(prefix = "mig", template = null) {
  const name = `${prefix}_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(template ? `CREATE DATABASE ${name} TEMPLATE ${template}` : `CREATE DATABASE ${name}`);
  await admin.end();
  created.add(name);
  return name;
}

async function dropDatabases(names = [...created]) {
  if (!ADMIN_URL || names.length === 0) return;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  for (const name of names) await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
  for (const name of names) created.delete(name);
}

async function withClient(name, fn) {
  const client = new pg.Client({ connectionString: dbUrl(name) });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Run the real runner CLI. */
function runner(args, { db, env = {} } = {}) {
  const result = spawnSync(process.execPath, [RUNNER, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      PGSSLMODE: "disable",
      DATABASE_URL: db ? dbUrl(db) : "",
      MIGRATION_DATABASE_URL: "",
      MIGRATION_CONFIRMATION: "",
      ...env,
    },
  });
  return { status: result.status, out: `${result.stdout}\n${result.stderr}` };
}

const APPLY = { MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS" };
const ADOPT = { MIGRATION_CONFIRMATION: "ADOPT_EXISTING_DATABASE" };

/** A fixture registry directory (copied into a temp dir). */
function fixtureRegistry(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "erp-migrations-"));
  for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
  return dir;
}

after(() => dropDatabases());

// ---------------------------------------------------------------------------
// PostgreSQL
// ---------------------------------------------------------------------------

describe("fresh installation from migrations alone", { skip: pgSkip }, () => {
  let db;
  before(async () => {
    db = await createDatabase("fresh");
  });

  it("refuses to apply without explicit confirmation and writes nothing", async () => {
    const result = runner(["apply"], { db });
    assert.equal(result.status, 2, result.out);
    await withClient(db, async (c) => {
      const { rows } = await c.query(
        "SELECT count(*)::int AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace"
      );
      assert.equal(rows[0].n, 0);
    });
  });

  it("builds the complete schema, identical to the committed manifest", async () => {
    const result = runner(["apply"], { db, env: APPLY });
    assert.equal(result.status, 0, result.out);
    const expected = readFileSync(SCHEMA_MANIFEST, "utf8").split("\n").filter(Boolean);
    const actual = await withClient(db, (c) => takeCatalogSnapshot(c));
    assert.deepEqual(actual, expected, "catalog after migrations must equal migrations/manifest/schema.tsv exactly");
  });

  it("records every migration with its checksum and passes full verification", async () => {
    const history = await withClient(db, (c) =>
      c.query("SELECT id, checksum, mode FROM schema_migrations ORDER BY id")
    );
    assert.deepEqual(
      history.rows.map((r) => [r.id, r.checksum, r.mode]),
      loadMigrations().map((m) => [m.id, m.checksum, "applied"])
    );
    const verify = runner(["verify"], { db });
    assert.equal(verify.status, 0, verify.out);
    assert.match(verify.out, /"ok": true/);
  });

  it("is idempotent: a second apply changes nothing", async () => {
    const before = await withClient(db, (c) => takeCatalogSnapshot(c));
    const result = runner(["apply"], { db, env: APPLY });
    assert.equal(result.status, 0, result.out);
    assert.match(result.out, /up to date/);
    assert.deepEqual(await withClient(db, (c) => takeCatalogSnapshot(c)), before);
  });

  it("fails closed when an applied migration's checksum was changed", async () => {
    await withClient(db, (c) =>
      c.query("UPDATE schema_migrations SET checksum = repeat('0', 64) WHERE id = '0002_reference_data'")
    );
    try {
      const apply = runner(["apply"], { db, env: APPLY });
      assert.notEqual(apply.status, 0);
      assert.match(apply.out, /Checksum mismatch/);
      assert.notEqual(runner(["verify"], { db }).status, 0);
    } finally {
      const real = loadMigrations().find((m) => m.id === "0002_reference_data").checksum;
      await withClient(db, (c) =>
        c.query("UPDATE schema_migrations SET checksum = $1 WHERE id = '0002_reference_data'", [real])
      );
    }
  });

  it("fails closed on unknown (newer) and out-of-order history", async () => {
    await withClient(db, (c) =>
      c.query(
        "INSERT INTO schema_migrations (id, checksum, mode, execution_ms) VALUES ('9999_from_the_future', repeat('9', 64), 'applied', 0)"
      )
    );
    let result = runner(["apply"], { db, env: APPLY });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /does not exist in this release/);
    await withClient(db, (c) => c.query("DELETE FROM schema_migrations WHERE id = '9999_from_the_future'"));

    const saved = await withClient(db, (c) =>
      c.query("SELECT * FROM schema_migrations WHERE id = '0002_reference_data'")
    );
    await withClient(db, (c) => c.query("DELETE FROM schema_migrations WHERE id = '0002_reference_data'"));
    try {
      result = runner(["apply"], { db, env: APPLY });
      assert.notEqual(result.status, 0);
      assert.match(result.out, /Out-of-order/);
    } finally {
      const row = saved.rows[0];
      await withClient(db, (c) =>
        c.query("INSERT INTO schema_migrations (id, checksum, mode, execution_ms) VALUES ($1, $2, $3, $4)", [
          row.id,
          row.checksum,
          row.mode,
          row.execution_ms,
        ])
      );
    }
    assert.equal(runner(["verify"], { db }).status, 0);
  });

  it("verification detects schema drift (missing column, weakened RLS)", async () => {
    const clone = await createDatabase("drift", db);
    await withClient(clone, (c) =>
      c.query(
        "ALTER TABLE vouchers NO FORCE ROW LEVEL SECURITY; ALTER TABLE companies DROP COLUMN IF EXISTS currency CASCADE"
      )
    );
    const verify = runner(["verify"], { db: clone });
    assert.notEqual(verify.status, 0);
    assert.match(verify.out, /public\.vouchers/);
    assert.match(verify.out, /public\.companies\.currency|companies/);
  });
});

describe("upgrade from the deployed 0037 schema", { skip: pgSkip }, () => {
  it("preserves migration history and converges to the same schema as a fresh installation", async () => {
    const db = await createDatabase("upgrade0037");
    const prefix = loadMigrations().filter((m) => m.number <= 37);
    const oldRegistry = fixtureRegistry(Object.fromEntries(prefix.map((m) => [m.file, m.sql])));
    const installed = runner(["apply"], { db, env: { ...APPLY, ERP_MIGRATIONS_DIR: oldRegistry } });
    assert.equal(installed.status, 0, installed.out);

    const readHistory = (c) => c.query("SELECT id, checksum, applied_at FROM schema_migrations ORDER BY id");
    const before = (await withClient(db, readHistory)).rows;
    assert.equal(before.length, 37);
    assert.equal(before[36].checksum, "c49170410d5633116f52d5c7a731f4ef6afcdfaa00e932319f270506fe9e99bc");
    const oldColumn = await withClient(db, (c) =>
      c.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='intercompany_destination_receipts' AND column_name='accounting_basis'"
      )
    );
    assert.equal(oldColumn.rowCount, 0);

    const upgraded = runner(["deploy"], { db });
    assert.equal(upgraded.status, 0, upgraded.out);
    const history = (await withClient(db, readHistory)).rows;
    assert.deepEqual(history.slice(0, 37), before, "already applied migrations must not be rewritten");
    assert.equal(history.length, loadMigrations().length);
    const catalog = await withClient(db, (c) => takeCatalogSnapshot(c));
    assert.deepEqual(catalog, readFileSync(SCHEMA_MANIFEST, "utf8").split("\n").filter(Boolean));
    const verified = runner(["verify"], { db });
    assert.equal(verified.status, 0, verified.out);
  });
});

describe("upgrade from 0077 as a restricted database owner", { skip: pgSkip }, () => {
  it("backfills deductions and enforces cross-company locks without leaking maintenance scope", async () => {
    const db = await createDatabase("upgrade0077");
    // The built-in schema owner cannot persist custom parameters or bypass
    // RLS. Install the trusted extension up front since this role also lacks
    // database CREATE. No new cluster roles or dynamically named DDL needed.
    await withClient(db, (c) => c.query("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public"));
    const owner = "pg_database_owner";
    const env = { PGOPTIONS: "-c role=pg_database_owner" };
    const migrations = loadMigrations();
    const prefix = fixtureRegistry(Object.fromEntries(migrations.slice(0, 77).map((m) => [m.file, m.sql])));
    const install = runner(["apply"], { db, env: { ...env, ...APPLY, ERP_MIGRATIONS_DIR: prefix } });
    assert.equal(install.status, 0, install.out);
    await withClient(db, (c) =>
      c.query(`
      INSERT INTO companies(id,code,name) VALUES (1,'A','A'),(2,'B','B');
      INSERT INTO employees(id,company_id,code,first_name,last_name,join_date)
        VALUES (1,1,'EMP','Test','Employee','2026-01-01');
      INSERT INTO salary_advances(id,company_id,employee_id,advance_date,amount,remaining_balance,is_opening_balance)
        VALUES (1,1,1,'2026-01-02',100,95,true);
      INSERT INTO salary_advance_deductions(id,salary_advance_id,payroll_month,deduction_amount,created_at)
        VALUES (1,1,'2026-01',5,'2026-01-03');
      INSERT INTO erp_management_period_events(company_id,revision,locked_through,baseline,snapshot_hash,actor_id,reason)
        VALUES (1,1,'2026-01-31','{"netPosition":0,"forUs":{},"onUs":{}}',repeat('a',64),'test','close');
    `)
    );

    // Simulate a failure at the very end of the pair. No intermediate
    // function definitions, payroll links or history rows can be committed.
    await withClient(db, (c) =>
      c.query("ALTER TABLE schema_migrations ADD CONSTRAINT stop_0079 CHECK (id NOT LIKE '0079%')")
    );
    const blocked = runner(["deploy"], { db, env });
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.out, /stop_0079/);
    await withClient(db, async (c) => {
      const before = await c.query(
        "SELECT count(*)::int AS applied, to_regclass('salary_advance_deduction_sources') AS sources FROM schema_migrations"
      );
      assert.deepEqual(before.rows, [{ applied: 77, sources: null }]);
      await c.query("ALTER TABLE schema_migrations DROP CONSTRAINT stop_0079");
    });
    const upgrade = runner(["deploy"], { db, env });
    assert.equal(upgrade.status, 0, upgrade.out);
    const verify = runner(["verify"], { db, env });
    assert.equal(verify.status, 0, verify.out);
    await withClient(db, async (c) => {
      const history = await c.query("SELECT id, checksum, applied_by FROM schema_migrations ORDER BY id");
      assert.deepEqual(
        history.rows,
        migrations.map(({ id, checksum }) => ({ id, checksum, applied_by: owner }))
      );
      await c.query("BEGIN; SET LOCAL ROLE pg_database_owner; SET LOCAL app.current_company_id = '2'");
      const privilege = await c.query(
        "SELECT has_parameter_privilege('app.company_scope_maintenance','SET') AS allowed"
      );
      assert.equal(privilege.rows[0].allowed, false);
      for (const scope of ["", "off", "on"]) {
        await c.query("SELECT set_config('app.company_scope_maintenance',$1,true)", [scope]);
        const checkScope = async () => {
          const setting = await c.query("SELECT current_setting('app.company_scope_maintenance') AS value");
          assert.equal(setting.rows[0].value, scope);
          const sources = await c.query("SELECT deduction_id, source_kind FROM salary_advance_deduction_sources");
          assert.deepEqual(sources.rows, scope === "on" ? [{ deduction_id: 1, source_kind: "manual" }] : []);
        };
        await c.query("SELECT erp_assert_accounting_date_open(1,'2026-02-01'), erp_assert_voucher_open(-1)");
        await checkScope();
        await c.query("SAVEPOINT closed");
        await assert.rejects(c.query("SELECT erp_assert_accounting_date_open(1,'2026-01-31')"), { code: "EPL01" });
        await c.query("ROLLBACK TO SAVEPOINT closed");
        await checkScope();
      }
      await c.query("ROLLBACK");
    });
  });
});

describe("upgrade from the deployed 0134 schema as a restricted database owner", { skip: pgSkip }, () => {
  it("applies every later migration with companies of each type, as the live database's owner", async () => {
    const db = await createDatabase("upgrade0134");
    await withClient(db, (c) => c.query("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public"));
    const env = { PGOPTIONS: "-c role=pg_database_owner" };
    const prefix = loadMigrations().filter((m) => m.number <= 134);
    const oldRegistry = fixtureRegistry(Object.fromEntries(prefix.map((m) => [m.file, m.sql])));
    const install = runner(["apply"], { db, env: { ...env, ...APPLY, ERP_MIGRATIONS_DIR: oldRegistry } });
    assert.equal(install.status, 0, install.out);
    await withClient(db, (c) =>
      c.query(`
      INSERT INTO companies(id,code,name,company_type) VALUES
        (1,'ERP','ERP','erp'),(2,'FACT','Factory','factory'),(3,'PROP','Properties','properties'),
        (4,'GOLD','Golden','supplier_partner'),(5,'PART','Partner','supplier_partner');
      INSERT INTO ledger_accounts(company_id,code,name,account_type,sub_type) VALUES
        (4,'GC1','Partner','Equity','gc_partner_capital'),(4,'GC2','Owner','Equity','gc_owner_capital'),
        (5,'GC1','Partner','Equity','gc_partner_capital');
      INSERT INTO factory_daybook_entries(id,company_id,tx_date,tx_type,description,meta_json) VALUES
        (1,2,'2026-01-01','BALE_STOCK_ENTRY','bales','{"bales":[{"id":7}]}'),
        (2,2,'2026-01-01','EXPENSE','expense','{"bales":[{"id":7}]}');
    `)
    );

    const upgrade = runner(["deploy"], { db, env });
    assert.equal(upgrade.status, 0, upgrade.out);
    await withClient(db, async (c) => {
      const rules = await c.query("SELECT id, special_rules FROM companies ORDER BY id");
      assert.deepEqual(
        rules.rows.map((row) => row.special_rules),
        [
          { gc_lshi_position: true, linked_shop_rent: true },
          { hmd16_waste_codes: true },
          {},
          { golden_coast: true },
          {},
        ]
      );
      const bales = await c.query("SELECT stock_entry_bale_ids AS ids FROM factory_daybook_entries ORDER BY id");
      assert.deepEqual(bales.rows, [{ ids: ["7"] }, { ids: null }]);
    });
  });
});

describe("POS draft currency upgrade 0081", { skip: pgSkip }, () => {
  it("preserves legacy draft denomination as unknown, widens rates, and records new quotes exactly", async () => {
    const db = await createDatabase("draftcurrency");
    const prefix = loadMigrations().filter((m) => m.number <= 80);
    const oldRegistry = fixtureRegistry(Object.fromEntries(prefix.map((m) => [m.file, m.sql])));
    const installed = runner(["apply"], { db, env: { ...APPLY, ERP_MIGRATIONS_DIR: oldRegistry } });
    assert.equal(installed.status, 0, installed.out);
    const seed = await withClient(db, async (c) => {
      const company = (
        await c.query(
          "INSERT INTO companies(code,name,company_type,base_currency,active) VALUES ('DRAFT-UPGRADE','Draft upgrade','erp','USD',true) RETURNING id"
        )
      ).rows[0].id;
      const location = (
        await c.query(
          "INSERT INTO locations(company_id,code,name,active) VALUES ($1,'DRAFT','Draft shop',true) RETURNING id",
          [company]
        )
      ).rows[0].id;
      const stock = (
        await c.query(
          "INSERT INTO stock_items(company_id,code,name,uom,selling_price,active) VALUES ($1,'DRAFT-ITEM','Draft item','PCS','40',true) RETURNING id",
          [company]
        )
      ).rows[0].id;
      const draft = (
        await c.query(
          "INSERT INTO draft_pos_sales(user_id,location_id,notes) VALUES ('legacy-draft-user',$1,'keep original') RETURNING id",
          [location]
        )
      ).rows[0].id;
      await c.query(
        "INSERT INTO draft_pos_sale_items(draft_id,stock_item_id,quantity,rate,amount) VALUES ($1,$2,2,1999.92,3999.84)",
        [draft, stock]
      );
      return { draft, stock, location };
    });
    const upgraded = runner(["apply"], { db, env: APPLY });
    assert.equal(upgraded.status, 0, upgraded.out);
    await withClient(db, async (c) => {
      const legacy = (
        await c.query("SELECT currency_code,exchange_rate,notes FROM draft_pos_sales WHERE id=$1", [seed.draft])
      ).rows[0];
      assert.deepEqual(legacy, { currency_code: null, exchange_rate: null, notes: "keep original" });
      const legacyItem = (
        await c.query("SELECT rate::text,amount::text FROM draft_pos_sale_items WHERE draft_id=$1", [seed.draft])
      ).rows[0];
      assert.equal(legacyItem.rate, "1999.920000");
      assert.equal(legacyItem.amount, "3999.84");
      const draft = (
        await c.query(
          "INSERT INTO draft_pos_sales(user_id,location_id,currency_code,exchange_rate) VALUES ('new-draft-user',$1,'ZMW',20.8) RETURNING id,exchange_rate::text",
          [seed.location]
        )
      ).rows[0];
      assert.equal(draft.exchange_rate, "20.8000000000");
      await c.query(
        "INSERT INTO draft_pos_sale_items(draft_id,stock_item_id,quantity,rate,amount) VALUES ($1,$2,1,96.153846,96.15)",
        [draft.id, seed.stock]
      );
      const newItem = (
        await c.query("SELECT rate::text,amount::text FROM draft_pos_sale_items WHERE draft_id=$1", [draft.id])
      ).rows[0];
      assert.deepEqual(newItem, { rate: "96.153846", amount: "96.15" });
    });
    assert.equal(runner(["verify"], { db }).status, 0);
    const secondApply = runner(["apply"], { db, env: APPLY });
    assert.equal(secondApply.status, 0, secondApply.out);
  });
});

describe("transactional application, partial failure and concurrency", { skip: pgSkip }, () => {
  it("rolls back a failing migration completely and resumes after the fix", async () => {
    const db = await createDatabase("partial");
    const dir = fixtureRegistry({
      "0001_one.sql": "CREATE TABLE one_t (id int);",
      "0002_two.sql": "CREATE TABLE two_t (id int);\nSELECT 1 / 0;",
    });
    const env = { ...APPLY, ERP_MIGRATIONS_DIR: dir };
    const failed = runner(["apply"], { db, env });
    assert.notEqual(failed.status, 0);
    assert.match(failed.out, /0002_two failed and was rolled back/);
    await withClient(db, async (c) => {
      const tables = await c.query(
        "SELECT to_regclass('one_t') IS NOT NULL AS one, to_regclass('two_t') IS NOT NULL AS two"
      );
      assert.deepEqual(tables.rows[0], { one: true, two: false });
      const history = await c.query("SELECT id FROM schema_migrations ORDER BY id");
      assert.deepEqual(
        history.rows.map((r) => r.id),
        ["0001_one"]
      );
    });
    writeFileSync(path.join(dir, "0002_two.sql"), "CREATE TABLE two_t (id int);");
    const fixed = runner(["apply"], { db, env });
    assert.equal(fixed.status, 0, fixed.out);
    await withClient(db, async (c) => {
      const history = await c.query("SELECT id FROM schema_migrations ORDER BY id");
      assert.deepEqual(
        history.rows.map((r) => r.id),
        ["0001_one", "0002_two"]
      );
    });
  });

  it("applies a multi-statement no-transaction migration one statement at a time", async () => {
    const db = await createDatabase("notx");
    const dir = fixtureRegistry({
      "0001_t.sql": "CREATE TABLE notx_t (a int, b int);",
      "0002_idx.sql":
        "-- migrate:no-transaction\nCREATE INDEX CONCURRENTLY notx_a_idx ON notx_t (a);\n" +
        "CREATE INDEX CONCURRENTLY notx_b_idx ON notx_t (b);\n",
    });
    const applied = runner(["apply"], { db, env: { ...APPLY, ERP_MIGRATIONS_DIR: dir } });
    assert.equal(applied.status, 0, applied.out);
    await withClient(db, async (c) => {
      const indexes = await c.query(
        "SELECT indexrelid::regclass::text AS name, indisvalid AS valid FROM pg_index WHERE indrelid = 'notx_t'::regclass ORDER BY 1"
      );
      assert.deepEqual(indexes.rows, [
        { name: "notx_a_idx", valid: true },
        { name: "notx_b_idx", valid: true },
      ]);
      const history = await c.query("SELECT details FROM schema_migrations WHERE id = '0002_idx'");
      assert.deepEqual(history.rows[0].details, { transactional: false });
    });
  });

  it("serialises concurrent runners: each migration is applied exactly once", async () => {
    const db = await createDatabase("concurrent");
    const dir = fixtureRegistry({
      "0001_slow.sql": "CREATE TABLE slow_t (id int);\nSELECT pg_sleep(2);",
      "0002_after.sql": "CREATE TABLE after_t (id int);",
    });
    const env = { ...process.env, PGSSLMODE: "disable", DATABASE_URL: dbUrl(db), ...APPLY, ERP_MIGRATIONS_DIR: dir };
    const runOnce = () =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [RUNNER, "apply"], { cwd: ROOT, env });
        let out = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (out += d));
        child.on("close", (status) => resolve({ status, out }));
      });
    const results = await Promise.all([runOnce(), runOnce(), runOnce()]);
    for (const r of results) assert.equal(r.status, 0, r.out);
    await withClient(db, async (c) => {
      const history = await c.query("SELECT id, count(*)::int AS n FROM schema_migrations GROUP BY id ORDER BY id");
      assert.deepEqual(history.rows, [
        { id: "0001_slow", n: 1 },
        { id: "0002_after", n: 1 },
      ]);
    });
  });
});

describe("existing-database adoption", { skip: pgSkip }, () => {
  /** A legacy ERP database: the baseline schema without migration history, then drifted. */
  async function legacyDatabase() {
    const db = await createDatabase("legacy");
    await withClient(db, async (c) => {
      await c.query("BEGIN");
      await c.query(loadMigrations()[0].sql);
      await c.query("COMMIT");
    });
    return db;
  }

  it("apply refuses to rebuild an existing database without history", async () => {
    const db = await legacyDatabase();
    const result = runner(["apply"], { db, env: APPLY });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /must be adopted, never rebuilt/);
    await withClient(db, async (c) => {
      const { rows } = await c.query("SELECT to_regclass('schema_migrations') IS NULL AS absent");
      assert.equal(rows[0].absent, true);
    });
  });

  it("adopts a drifted legacy database: restores missing objects, keeps legacy objects and data, never replays", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      // Legacy state: missing column, missing index, missing policy, old function body,
      // narrower numeric scale, RLS not forced; plus legacy archive table with data.
      await c.query("ALTER TABLE companies DROP COLUMN IF EXISTS currency CASCADE");
      await c.query("DROP INDEX IF EXISTS sales_items_voucher_idx");
      await c.query("DROP POLICY IF EXISTS voucher_entries_company_scope_policy ON voucher_entries");
      await c.query("ALTER TABLE vouchers NO FORCE ROW LEVEL SECURITY");
      await c.query("CREATE OR REPLACE FUNCTION erp_current_company_id() RETURNS integer LANGUAGE sql AS 'SELECT 1'");
      await c.query("ALTER TABLE factory_settings ALTER COLUMN labor_cost_per_kg TYPE numeric(10,4)");
      await c.query("CREATE TABLE legacy_archive_2026 (id int PRIMARY KEY, note text)");
      await c.query("INSERT INTO legacy_archive_2026 VALUES (1, 'kept')");
    });
    const plan = runner(["adopt"], { db });
    assert.equal(plan.status, 0, plan.out);
    assert.match(plan.out, /"mode": "adopt-plan"/);
    await withClient(db, async (c) => {
      const { rows } = await c.query("SELECT to_regclass('schema_migrations') IS NULL AS absent");
      assert.equal(rows[0].absent, true, "plan mode must not write");
    });

    const refused = runner(["adopt", "--apply"], { db });
    assert.equal(refused.status, 2, "adoption requires explicit confirmation");

    const adopted = runner(["adopt", "--apply"], { db, env: ADOPT });
    assert.equal(adopted.status, 0, adopted.out);
    const applied = runner(["apply"], { db, env: APPLY });
    assert.equal(applied.status, 0, applied.out);
    const verify = runner(["verify"], { db });
    assert.equal(verify.status, 0, verify.out);

    await withClient(db, async (c) => {
      const history = await c.query("SELECT id, mode FROM schema_migrations ORDER BY id");
      assert.equal(history.rows[0].id, "0001_baseline_schema");
      assert.equal(history.rows[0].mode, "adopted");
      assert.ok(history.rows.slice(1).every((r) => r.mode === "applied"));
      const kept = await c.query("SELECT note FROM legacy_archive_2026 WHERE id = 1");
      assert.equal(kept.rows[0].note, "kept");
    });
  });

  it("adopts a database whose CHECK constraints were created from source SQL, as production's were", async () => {
    // The baseline is pg_dump output; production created the same constraints from
    // source SQL, which PostgreSQL stores (and renders) in a different but equivalent form.
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      await c.query("ALTER TABLE account_display_layout DROP CONSTRAINT account_display_layout_node_type_check");
      await c.query(
        "ALTER TABLE account_display_layout ADD CONSTRAINT account_display_layout_node_type_check CHECK (node_type IN ('group','ledger'))"
      );
      const { rows } = await c.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'account_display_layout_node_type_check'"
      );
      assert.match(rows[0].def, /\]\)::text\[\]/, "fixture must be in the source-SQL form");
    });
    const adopted = runner(["adopt", "--apply"], { db, env: ADOPT });
    assert.equal(adopted.status, 0, adopted.out);
    const applied = runner(["apply"], { db, env: APPLY });
    assert.equal(applied.status, 0, applied.out);
    const verify = runner(["verify"], { db });
    assert.equal(verify.status, 0, verify.out);
  });

  it("blocks adoption (changing nothing) when a difference cannot be fixed losslessly", async () => {
    const db = await legacyDatabase();
    await withClient(db, (c) =>
      c.query("ALTER TABLE factory_settings ALTER COLUMN labor_cost_per_kg TYPE numeric(10,8)")
    );
    const before = await withClient(db, (c) => takeCatalogSnapshot(c));
    const plan = runner(["adopt"], { db });
    assert.notEqual(plan.status, 0);
    assert.match(plan.out, /not provably lossless/);
    const result = runner(["adopt", "--apply"], { db, env: ADOPT });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /Adoption blocked/);
    assert.deepEqual(await withClient(db, (c) => takeCatalogSnapshot(c)), before);
  });

  it("rolls back the whole adoption when existing data violates the baseline", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      await c.query("ALTER TABLE label_design_colors DROP CONSTRAINT IF EXISTS label_design_colors_slug_key");
      await c.query(
        "INSERT INTO label_design_colors (slug, label, color_hex, sort_order) VALUES ('dup','a','#000000',1), ('dup','b','#000000',2)"
      );
    });
    const before = await withClient(db, (c) => takeCatalogSnapshot(c));
    const result = runner(["adopt", "--apply"], { db, env: ADOPT });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /rolled back; nothing changed/);
    assert.deepEqual(await withClient(db, (c) => takeCatalogSnapshot(c)), before);
    const rows = await withClient(db, (c) =>
      c.query("SELECT count(*)::int AS n FROM label_design_colors WHERE slug = 'dup'")
    );
    assert.equal(rows.rows[0].n, 2, "data is untouched");
  });

  it("adds missing foreign keys to populated tables NOT VALID: historical orphans are kept, new rows are enforced", async () => {
    const db = await legacyDatabase();
    const fk = await withClient(db, async (c) => {
      const { rows } = await c.query(`
        SELECT conname, conrelid::regclass::text AS tbl, pg_get_constraintdef(oid) AS def
          FROM pg_constraint WHERE contype = 'f' AND conrelid = 'public.bale_sequences'::regclass LIMIT 1`);
      const row = rows[0];
      await c.query(`ALTER TABLE ${row.tbl} DROP CONSTRAINT ${row.conname}`);
      await c.query("INSERT INTO bale_sequences (company_id) VALUES (987654)"); // orphan: no such company
      return row;
    });
    const adopted = runner(["adopt", "--apply"], { db, env: ADOPT });
    assert.equal(adopted.status, 0, adopted.out);
    await withClient(db, async (c) => {
      const { rows } = await c.query(
        "SELECT convalidated FROM pg_constraint WHERE conname = $1 AND conrelid = $2::regclass",
        [fk.conname, fk.tbl]
      );
      assert.equal(rows[0].convalidated, false, "added without scanning history");
      const orphan = await c.query("SELECT count(*)::int AS n FROM bale_sequences WHERE company_id = 987654");
      assert.equal(orphan.rows[0].n, 1, "historical row untouched");
      await assert.rejects(c.query("INSERT INTO bale_sequences (company_id) VALUES (987655)"), /foreign key/);
    });
    assert.equal(runner(["apply"], { db, env: APPLY }).status, 0);
    assert.equal(runner(["verify"], { db }).status, 0);
  });

  it("plan mode runs read-only data checks and reports rows that would block adoption", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      await c.query("ALTER TABLE label_design_colors DROP CONSTRAINT IF EXISTS label_design_colors_slug_key");
      await c.query(
        "INSERT INTO label_design_colors (slug, label, color_hex, sort_order) VALUES ('dup','a','#000000',1), ('dup','b','#000000',2)"
      );
    });
    const plan = runner(["adopt"], { db });
    assert.notEqual(plan.status, 0);
    assert.match(plan.out, /data: 1 existing row\(s\)\/group\(s\) block/);
    const dryRun = runner(["adopt", "--dry-run"], { db });
    assert.notEqual(dryRun.status, 0);
    assert.match(dryRun.out, /dry run failed and was rolled back; nothing changed/);
    await withClient(db, async (c) => {
      const { rows } = await c.query("SELECT to_regclass('schema_migrations') IS NULL AS absent");
      assert.equal(rows[0].absent, true);
    });
  });

  it("does not treat NULL-containing keys as duplicates of a missing ordinary UNIQUE index", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      await c.query("DROP INDEX whatsapp_recipients_company_chat_unique");
      // Valid under PostgreSQL UNIQUE semantics: NULL company_id keys are distinct.
      await c.query(
        "INSERT INTO whatsapp_recipients (chat_id, company_id) VALUES ('same-chat', NULL), ('same-chat', NULL)"
      );
    });
    const plan = runner(["adopt"], { db });
    assert.equal(plan.status, 0, plan.out);
    assert.doesNotMatch(plan.out, /data: \d+ existing row/);
    assert.equal(runner(["adopt", "--apply"], { db, env: ADOPT }).status, 0);
    assert.equal(runner(["apply"], { db, env: APPLY }).status, 0);
    const verify = runner(["verify"], { db });
    assert.equal(verify.status, 0, verify.out);
  });

  it("defers data checks on columns the plan adds instead of querying them before they exist", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      // Drops the column together with its FK and the unique index that uses it.
      await c.query("ALTER TABLE whatsapp_recipients DROP COLUMN company_id CASCADE");
      await c.query("INSERT INTO whatsapp_recipients (chat_id) VALUES ('chat-a'), ('chat-b')");
    });
    const plan = runner(["adopt"], { db });
    assert.equal(plan.status, 0, plan.out);
    assert.match(plan.out, /ADD COLUMN company_id/);
    assert.match(plan.out, /"deferred"/);
    assert.match(plan.out, /depend on columns this plan adds/);
    const dryRun = runner(["adopt", "--dry-run"], { db });
    assert.equal(dryRun.status, 0, dryRun.out);
    assert.match(dryRun.out, /rolled back/);
  });

  it("refuses to adopt an empty database or one that already has history", async () => {
    const empty = await createDatabase("empty");
    let result = runner(["adopt"], { db: empty });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /empty/);
    const fresh = await createDatabase("hist");
    assert.equal(runner(["apply"], { db: fresh, env: APPLY }).status, 0);
    result = runner(["adopt"], { db: fresh });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /already has migration history/);
  });
});

describe("deploy release step (npm start)", { skip: pgSkip }, () => {
  /** A legacy ERP database: the baseline schema without migration history. */
  async function legacyDatabase() {
    const db = await createDatabase("deploy");
    await withClient(db, async (c) => {
      await c.query("BEGIN");
      await c.query(loadMigrations()[0].sql);
      await c.query("COMMIT");
    });
    return db;
  }

  it("adopts a legacy database once, applies every migration, then is a no-op", async () => {
    const db = await legacyDatabase();
    await withClient(db, async (c) => {
      // As production created it: the CHECK in source-SQL form, plus kept legacy data.
      await c.query("ALTER TABLE account_display_layout DROP CONSTRAINT account_display_layout_node_type_check");
      await c.query(
        "ALTER TABLE account_display_layout ADD CONSTRAINT account_display_layout_node_type_check CHECK (node_type IN ('group','ledger'))"
      );
      await c.query("CREATE TABLE legacy_archive_deploy (id int PRIMARY KEY)");
      await c.query("INSERT INTO legacy_archive_deploy VALUES (1)");
    });
    // No confirmation variable: the release step supplies its own.
    const first = runner(["deploy"], { db });
    assert.equal(first.status, 0, first.out);
    assert.match(first.out, /adopting it \(one time\)/);
    assert.match(first.out, /Applied 000[2-9]_/);
    const verify = runner(["verify"], { db });
    assert.equal(verify.status, 0, verify.out);
    await withClient(db, async (c) => {
      const { rows } = await c.query("SELECT id, mode FROM schema_migrations ORDER BY id");
      assert.equal(rows[0].mode, "adopted");
      assert.equal(rows.length, loadMigrations().length);
      assert.equal((await c.query("SELECT count(*)::int AS n FROM legacy_archive_deploy")).rows[0].n, 1);
    });
    const second = runner(["deploy"], { db });
    assert.equal(second.status, 0, second.out);
    assert.doesNotMatch(second.out, /adopting/);
    assert.match(second.out, /up to date; nothing applied/);
  });

  it("migrates through MIGRATION_DATABASE_URL when the application's DATABASE_URL is another role", async () => {
    const db = await createDatabase("deployowner");
    // DATABASE_URL names a database that does not exist: only the owner URL may be used.
    const result = runner(["deploy"], {
      env: { DATABASE_URL: dbUrl(`${db}_runtime_absent`), MIGRATION_DATABASE_URL: dbUrl(db) },
    });
    assert.equal(result.status, 0, result.out);
    assert.equal(runner(["verify"], { db }).status, 0);
  });

  it("prepares the restricted login, and the server connects as it", async () => {
    const db = await createDatabase("deploylogin");
    // The owner of a hosted database: may create roles, is no superuser.
    const ownerUrl = new URL(dbUrl(db));
    ownerUrl.username = "restricted_login_test_owner";
    ownerUrl.password = "owner-pass/word";
    await withClient(db, async (c) => {
      const hadLogin = await c.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [RESTRICTED_LOGIN]);
      assert.equal(hadLogin.rows.length, 0, "the test server already has the restricted login");
      await c.query("CREATE ROLE restricted_login_test_owner LOGIN CREATEROLE PASSWORD 'owner-pass/word'");
      await c.query("GRANT erp_app TO restricted_login_test_owner WITH ADMIN TRUE, INHERIT FALSE, SET FALSE");
      await c.query("ALTER SCHEMA public OWNER TO restricted_login_test_owner");
      await c.query(`DO $$ BEGIN
        EXECUTE format('ALTER DATABASE %I OWNER TO restricted_login_test_owner', current_database());
      END $$`);
    });
    const env = { DATABASE_URL: ownerUrl.toString(), DATABASE_RESTRICTED_LOGIN: "1" };
    try {
      for (let start = 0; start < 2; start++) {
        const result = runner(["deploy"], { env });
        assert.equal(result.status, 0, result.out);
        assert.match(result.out, /Restricted database login is ready/);
        assert.doesNotMatch(result.out, /SCRAM|pass\/word/);
      }
      const server = { ...env };
      switchToRestrictedLogin(server);
      const client = new pg.Client({ connectionString: server.DATABASE_URL });
      await client.connect();
      try {
        const posture = await readRuntimeRolePosture(client);
        assert.equal(posture.role, RESTRICTED_LOGIN);
        assert.equal(posture.restricted, true);
        await assert.rejects(client.query("SELECT erp_current_company_id()"), { code: "22023" });
        await assert.rejects(client.query("CREATE TABLE made_at_runtime (id int)"), { code: "42501" });
        await assert.rejects(client.query("SET ROLE restricted_login_test_owner"), { code: "42501" });
      } finally {
        await client.end();
      }
      // A login somebody widened is refused, so the previous release keeps serving.
      await withClient(db, (c) => c.query("ALTER ROLE erp_app_login BYPASSRLS"));
      const widened = runner(["deploy"], { env });
      assert.notEqual(widened.status, 0);
    } finally {
      await dropDatabases([db]);
      const admin = new pg.Client({ connectionString: ADMIN_URL });
      await admin.connect();
      await admin.query("DROP ROLE IF EXISTS erp_app_login");
      await admin.query("DROP ROLE IF EXISTS restricted_login_test_owner");
      await admin.end();
    }
  });

  it("builds an empty database from the migrations", async () => {
    const db = await createDatabase("deployempty");
    const result = runner(["deploy"], { db });
    assert.equal(result.status, 0, result.out);
    assert.doesNotMatch(result.out, /adopting/);
    assert.equal(runner(["verify"], { db }).status, 0);
  });

  it("refuses, changing nothing, when adoption is blocked; the server is then not started", async () => {
    const db = await legacyDatabase();
    await withClient(db, (c) =>
      c.query("ALTER TABLE factory_settings ALTER COLUMN labor_cost_per_kg TYPE numeric(10,8)")
    );
    const before = await withClient(db, (c) => takeCatalogSnapshot(c));
    const result = runner(["deploy"], { db });
    assert.notEqual(result.status, 0);
    assert.match(result.out, /Adoption blocked/);
    assert.deepEqual(await withClient(db, (c) => takeCatalogSnapshot(c)), before);
  });

  it("can be skipped explicitly", async () => {
    const db = await legacyDatabase();
    const result = runner(["deploy"], { db, env: { SKIP_DEPLOY_MIGRATIONS: "1" } });
    assert.equal(result.status, 0, result.out);
    assert.match(result.out, /skipped/);
    await withClient(db, async (c) => {
      const { rows } = await c.query("SELECT to_regclass('schema_migrations') IS NULL AS absent");
      assert.equal(rows[0].absent, true);
    });
  });
});

describe("startup schema gate", { skip: pgSkip }, () => {
  it("passes on a migrated database and refuses on a missing, incomplete or behind database", async () => {
    const { verifyStartupSchema, DatabaseSchemaMismatchError } =
      await import("../../server/schema/startupSchemaGate.mjs");
    const db = await createDatabase("gate");
    await assert.rejects(verifyStartupSchema({ connectionString: dbUrl(db) }), DatabaseSchemaMismatchError);
    assert.equal(runner(["apply"], { db, env: APPLY }).status, 0);
    const result = await verifyStartupSchema({ connectionString: dbUrl(db) });
    assert.equal(result.ok, true);

    await withClient(db, (c) => c.query("ALTER TABLE vouchers DROP COLUMN IF EXISTS currency CASCADE"));
    await assert.rejects(
      verifyStartupSchema({ connectionString: dbUrl(db) }),
      /missing column public\.vouchers\.currency/
    );

    await withClient(db, (c) =>
      c.query("DELETE FROM schema_migrations WHERE id = (SELECT max(id) FROM schema_migrations)")
    );
    await assert.rejects(verifyStartupSchema({ connectionString: dbUrl(db) }), /Pending migrations/);
  });
});
