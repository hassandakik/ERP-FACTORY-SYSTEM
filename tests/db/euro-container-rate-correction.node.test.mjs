// Runs the actual 0117 data correction through the real migration runner, as a
// role that is held to one company at a time, against disposable data.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, it } from "node:test";
import pg from "pg";
import { loadMigrations } from "../../server/schema/migrationRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ADMIN_URL = process.env.MIGRATION_TEST_ADMIN_URL;
const MIGRATION = "0117_correct_five_euro_container_rates.sql";
const options = { skip: !ADMIN_URL && "MIGRATION_TEST_ADMIN_URL is required", timeout: 120000 };

const suffix = process.pid + "_" + Math.random().toString(36).slice(2, 8);
const dbName = "euro_rates_" + suffix;
const role = "euro_owner_" + suffix;
const password = "fixture_" + suffix;
let registry;
let admin;
let db;
let ownerUrl;

function run(url) {
  const result = spawnSync(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_URL: url,
      MIGRATION_DATABASE_URL: "",
      MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
      PGSSLMODE: "disable",
      ERP_MIGRATIONS_DIR: registry,
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

const rows = async (text) => (await db.query({ text, rowMode: "array" })).rows;

/** Every value the correction may touch, to prove that nothing moved. */
const snapshot = async () => ({
  containers: await rows("SELECT * FROM factory_containers ORDER BY id"),
  stock: await rows("SELECT * FROM factory_raw_stock ORDER BY id"),
  receipts: await rows("SELECT * FROM factory_container_receipts ORDER BY id"),
  sources: await rows("SELECT * FROM factory_mix_batch_sources ORDER BY id"),
  batches: await rows("SELECT * FROM factory_mix_batches ORDER BY id"),
  suppliers: await rows("SELECT * FROM factory_suppliers ORDER BY id"),
  vouchers: await rows("SELECT * FROM vouchers ORDER BY id"),
  entries: await rows("SELECT * FROM voucher_entries ORDER BY id"),
  daybook: await rows("SELECT * FROM factory_daybook_entries ORDER BY id"),
  audit: await rows("SELECT * FROM audit_log ORDER BY id"),
});

/** Prepares a difference, runs the correction and expects it to change nothing; all undone. */
async function tryCorrection(prepare) {
  await db.query("BEGIN");
  try {
    await db.query("SELECT set_config('app.current_company_id', '12', true)");
    await prepare();
    const before = await snapshot();
    await db.query(readFileSync(path.join(ROOT, "migrations", MIGRATION), "utf8"));
    assert.deepEqual(await snapshot(), before);
  } finally {
    await db.query("ROLLBACK");
  }
}

before(async () => {
  if (!ADMIN_URL) return;
  registry = mkdtempSync(path.join(tmpdir(), "euro-rates-"));
  admin = new pg.Client({ connectionString: ADMIN_URL, ssl: false });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`);
  const adminDbUrl = new URL(ADMIN_URL);
  adminDbUrl.pathname = "/" + dbName;
  for (const migration of loadMigrations()) {
    if (migration.number >= 117) break;
    copyFileSync(path.join(ROOT, "migrations", migration.file), path.join(registry, migration.file));
  }
  run(adminDbUrl.href);
  db = new pg.Client({ connectionString: adminDbUrl.href, ssl: false });
  await db.connect();
  await db.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${role};
    GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role};
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
  await db.query(readFileSync(path.join(ROOT, "tests/db/fixtures/euro-container-rates.sql"), "utf8"));
  const url = new URL(adminDbUrl.href);
  url.username = role;
  url.password = password;
  ownerUrl = url.href;
});

after(async () => {
  if (!admin) return;
  await db?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.query(`DROP ROLE IF EXISTS ${role}`);
  await admin.end();
  rmSync(registry, { recursive: true, force: true });
});

it("changes nothing when a record is no longer as approved", options, async () => {
  await tryCorrection(() => db.query("UPDATE factory_containers SET rate_per_kg_usd = 0.6 WHERE id = 166"));
  await tryCorrection(() => db.query("UPDATE vouchers SET deleted_at = now() WHERE id = 12431"));
  await tryCorrection(() => db.query("UPDATE factory_raw_stock SET used_kg = 100 WHERE id = 244"));
  await tryCorrection(() =>
    db.query("UPDATE factory_offload_additional_charges SET amount = amount + 50 WHERE container_id = 167")
  );
  await tryCorrection(() => db.query("UPDATE factory_mix_batch_sources SET created_at = '2026-06-01' WHERE id = 1"));
  await tryCorrection(() =>
    db.query(`SET LOCAL session_replication_role = replica;
    INSERT INTO fiscal_period_closures(company_id, period_start_date, period_end_date, status, closed_by_user_id, closing_voucher_id,
        net_income, total_income, total_expense, retained_earnings_account_id)
      VALUES (12, '2026-01-01', '2026-06-30', 'CLOSED', 'fixture', 20000, 0, 0, 0, 814);
    SET LOCAL session_replication_role = origin`)
  );
});

it("moves the five containers, their batches, stock and vouchers to 1.12 once", options, async () => {
  const untouched = await rows("SELECT * FROM voucher_entries WHERE voucher_id = 20000 ORDER BY id");
  copyFileSync(path.join(ROOT, "migrations", MIGRATION), path.join(registry, MIGRATION));
  run(ownerUrl);

  assert.deepEqual(
    await rows(`SELECT id, fx_rate_to_usd::float8, fx_rate_to_usd_offload::float8, rate_per_kg_usd::float8,
      round(final_payable_amount_usd, 2)::float8 FROM factory_containers ORDER BY id`),
    [
      [124, 1.12, 1.12, 0.559841, 11745.46],
      [133, 1.12, 1.12, 0.564452, 12079.28],
      [137, 1.12, 1.12, 0.666581, 13784.9],
      [166, 1.12, 1.12, 0.5584, 11670.56],
      [167, 1.12, 1.12, 0.560342, 11638.3],
    ]
  );
  assert.deepEqual(
    await rows("SELECT cost_per_kg::float8, cost_per_kg_usd::float8 FROM factory_raw_stock WHERE id = 243"),
    [[0.595162, 0.666581]]
  );
  assert.deepEqual(
    await rows(
      "SELECT fixed_cost_per_kg::float8, fixed_cost_per_kg_usd::float8, fx_rate_to_usd::float8 FROM factory_container_receipts"
    ),
    [[0.53503, 0.599234, 1.12]]
  );

  // Batch 1 used all of container 124 and batch 2 all of 137; the rest is still in stock.
  assert.deepEqual(await rows("SELECT id, total_cost::float8 FROM factory_mix_batch_sources ORDER BY id"), [
    [1, 11400.656],
    [2, 13682.16],
    [3, 10340],
  ]);
  assert.deepEqual(
    await rows("SELECT id, total_cost::float8, round(cost_per_kg, 6)::float8 FROM factory_mix_batches ORDER BY id"),
    [
      [1, 11400.656, 0.543406],
      [2, 24022.16, 0.580807],
    ]
  );
  assert.deepEqual(
    await rows(
      "SELECT id, round((current_raw_material_cost_per_kg_usd - 0.5) * 63070, 2)::float8 FROM factory_suppliers WHERE id = 41"
    ),
    [[41, 2743.63]]
  );
  assert.deepEqual(
    await rows("SELECT current_raw_material_cost_per_kg_usd::float8 FROM factory_suppliers WHERE id = 46"),
    [[0.6]]
  );

  assert.deepEqual(
    await rows(`SELECT v.id, v.total_amount::float8, sum(e.debit_amount)::float8, sum(e.credit_amount)::float8,
        sum(e.transaction_debit_amount)::float8, max(e.historical_exchange_rate)::float8
      FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id WHERE v.id <> 20000 GROUP BY v.id ORDER BY v.id`),
    [
      [8962, 7588.8, 8499.46, 8499.46, 7588.8, 1.12],
      [9378, 7743.6, 8672.83, 8672.83, 7743.6, 1.12],
      [9594, 7238, 8106.56, 8106.56, 7238, 1.12],
      [10567, 7574.4, 8483.33, 8483.33, 7574.4, 1.12],
      [10705, 7545.6, 8451.07, 8451.07, 7545.6, 1.12],
      [12431, 3785.6, 3785.6, 3785.6, 3785.6, 1],
    ]
  );
  assert.deepEqual(await rows("SELECT * FROM voucher_entries WHERE voucher_id = 20000 ORDER BY id"), untouched);
  assert.deepEqual(
    await rows(
      "SELECT description, amount_currency::float8, amount_usd::float8, fx_rate_to_usd::float8 FROM factory_daybook_entries ORDER BY id"
    ),
    [
      ["FFAU4505143", 7588.8, 8499.46, 1.12],
      ["Offloaded: 20680.000 kg at 0.535030/kg (inclusive)", 11064.43, 12392.16, 1.12],
    ]
  );
  assert.deepEqual(
    await rows(
      "SELECT table_name, count(*)::int FROM audit_log WHERE action = 'correct-euro-rate' GROUP BY 1 ORDER BY 1"
    ),
    [
      ["factory_containers", 5],
      ["vouchers", 6],
    ]
  );

  await tryCorrection(() => db.query("SELECT 1"));
});
