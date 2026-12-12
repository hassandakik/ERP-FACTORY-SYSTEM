/**
 * Migration registry tests (no database). Split from
 * tests/db/migration-runner.node.test.mjs, which keeps the PostgreSQL tests.
 *
 *   node --test tests/db/migration-registry.node.test.mjs
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  MIGRATIONS_DIR,
  BASELINE_MANIFEST,
  SCHEMA_MANIFEST,
  loadMigrations,
  reconcileHistory,
  sha256,
} from "../../server/schema/migrationRegistry.mjs";
import { canonicalExpressions, compareSnapshots, parseSnapshot } from "../../server/schema/schemaCatalog.mjs";
import { adoptionDataChecks, isLosslessTypeChange } from "../../scripts/db/lib/schemaDdl.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RUNNER = path.join(ROOT, "scripts/db/migrate.mjs");

/** Run the real runner CLI without a database. */
function runner(args) {
  const result = spawnSync(process.execPath, [RUNNER, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, PGSSLMODE: "disable", DATABASE_URL: "", MIGRATION_CONFIRMATION: "" },
  });
  return { status: result.status, out: `${result.stdout}\n${result.stderr}` };
}

/** A fixture registry directory (copied into a temp dir). */
function fixtureRegistry(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "erp-migrations-"));
  for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
  return dir;
}

describe("migration registry", () => {
  const migrations = loadMigrations();

  it("has contiguous, unique, well-formed migration files starting with the baseline", () => {
    assert.ok(migrations.length >= 2);
    assert.equal(migrations[0].id, "0001_baseline_schema");
    const ids = new Set(migrations.map((m) => m.id));
    assert.equal(ids.size, migrations.length);
    migrations.forEach((m, index) => {
      assert.equal(m.number, index + 1);
      assert.match(m.file, /^\d{4}_[a-z0-9_]+\.sql$/);
      assert.ok(m.sql.trim().length > 0);
    });
  });

  it("computes stable SHA-256 checksums of the exact bytes", () => {
    for (const m of migrations) {
      assert.equal(m.checksum, sha256(readFileSync(path.join(MIGRATIONS_DIR, m.file), "utf8")));
      assert.equal(m.checksum, loadMigrations().find((x) => x.id === m.id).checksum);
    }
  });

  it("preserves the already-deployed 0037 historical PO provenance checksum", () => {
    const applied = migrations.find((m) => m.id === "0037_intercompany_historical_po_provenance");
    assert.ok(applied);
    assert.equal(applied.checksum, "c49170410d5633116f52d5c7a731f4ef6afcdfaa00e932319f270506fe9e99bc");
    const pending = reconcileHistory(
      migrations,
      migrations.slice(0, 37).map(({ id, checksum }) => ({ id, checksum }))
    ).pending;
    assert.equal(pending[0].number, 38);
    assert.ok(pending.some((m) => m.id === "0046_intercompany_historical_periodic_receipt_basis"));
  });

  it("baseline is a clean schema dump: no psql meta-commands, owners, roles or data", () => {
    const sql = migrations[0].sql;
    assert.doesNotMatch(sql, /^\\/m, "psql meta-commands (\\restrict etc.) must be stripped");
    assert.doesNotMatch(sql, /\bOWNER TO\b/);
    assert.doesNotMatch(sql, /^\s*GRANT\b/m);
    assert.doesNotMatch(sql, /^COPY \S+ .* FROM stdin;$/m, "schema-only: no table data");
    assert.doesNotMatch(sql, /^SELECT pg_catalog\.setval\(/m, "schema-only: no sequence positions");
    assert.doesNotMatch(sql, /^SET (?!LOCAL)/m, "session settings must be transaction-local");
    const code = sql
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join("\n");
    for (const debris of [
      "currency_fix_backup_",
      "backup_customer_orders_166",
      "_orphan_archive_",
      "intercompany_trades",
    ]) {
      assert.ok(!code.includes(debris), `baseline must not contain ${debris}`);
    }
  });

  it("manifests parse and the full manifest includes the baseline's security objects", () => {
    const baseline = parseSnapshot(readFileSync(BASELINE_MANIFEST, "utf8").split("\n"));
    const full = parseSnapshot(readFileSync(SCHEMA_MANIFEST, "utf8").split("\n"));
    assert.ok(baseline.length > 9000);
    assert.ok(full.length > 9000, "the full schema is complete");
    const find = (kind, identity) => full.find((e) => e.kind === kind && e.identity === identity);
    // Tenant isolation, financial integrity and audit controls that must exist.
    assert.equal(find("table", "public.vouchers").def.rls, true);
    assert.equal(find("table", "public.vouchers").def.forceRls, true);
    assert.ok(find("policy", "public.voucher_entries.voucher_entries_company_scope_policy"));
    assert.ok(find("function", "public.erp_current_company_id()"));
    // Loading-agent schema must be present on a fresh migrated database, not
    // available only after the old manual TablePlus script has been run.
    assert.ok(find("column", "public.customer_orders.agent_name"));
    assert.ok(find("table", "public.factory_loading_agents"));
    assert.ok(find("index", "public.factory_loading_agents_company_name_ci_uniq"));
    assert.ok(
      full.some(
        (e) => e.kind === "trigger" && e.identity.startsWith("public.vouchers.") && /closed_period/.test(e.identity)
      )
    );
    assert.ok(full.some((e) => e.kind === "trigger" && e.identity.startsWith("public.audit_log.")));
    const secdef = full.filter((e) => e.kind === "function" && /SECURITY DEFINER/.test(e.def.def ?? ""));
    for (const fn of secdef)
      assert.equal(fn.def.publicExecute, false, `${fn.identity} must not be executable by PUBLIC`);
  });

  it("rejects bad names, gaps, empty files and unmanaged transaction control", () => {
    assert.throws(
      () => loadMigrations(fixtureRegistry({ "0001_ok.sql": "SELECT 1;", "2_bad.sql": "SELECT 1;" })),
      /Invalid migration file name/
    );
    assert.throws(
      () => loadMigrations(fixtureRegistry({ "0001_a.sql": "SELECT 1;", "0003_c.sql": "SELECT 1;" })),
      /contiguous/
    );
    assert.throws(() => loadMigrations(fixtureRegistry({ "0001_a.sql": "  \n" })), /Empty migration/);
    assert.throws(
      () => loadMigrations(fixtureRegistry({ "0001_a.sql": "BEGIN;\nSELECT 1;\nCOMMIT;" })),
      /transaction control/
    );
    assert.throws(
      () => loadMigrations(fixtureRegistry({ "0001_a.sql": "CREATE INDEX CONCURRENTLY i ON t (a);" })),
      /CONCURRENTLY/
    );
    const ok = loadMigrations(
      fixtureRegistry({
        "0001_a.sql": "-- migrate:no-transaction\nCREATE INDEX CONCURRENTLY IF NOT EXISTS i ON t (a);",
      })
    );
    assert.equal(ok[0].transactional, false);
    assert.deepEqual(ok[0].statements, ["CREATE INDEX CONCURRENTLY IF NOT EXISTS i ON t (a)"]);
  });

  it("splits a no-transaction migration into single statements and refuses dollar quoting", () => {
    const [migration] = loadMigrations(
      fixtureRegistry({
        "0001_a.sql":
          "-- migrate:no-transaction\n-- a comment; with a semicolon\nCREATE INDEX CONCURRENTLY a ON t (a);\n" +
          "/* block; comment */ CREATE INDEX CONCURRENTLY b ON t ((regexp_replace(c, ';', '', 'g')));\n",
      })
    );
    assert.deepEqual(migration.statements, [
      "CREATE INDEX CONCURRENTLY a ON t (a)",
      "CREATE INDEX CONCURRENTLY b ON t ((regexp_replace(c, ';', '', 'g')))",
    ]);
    assert.throws(
      () =>
        loadMigrations(fixtureRegistry({ "0001_a.sql": "-- migrate:no-transaction\nDO $$ BEGIN PERFORM 1; END $$;" })),
      /dollar-quoted/
    );
  });

  it("history reconciliation fails closed on unknown, modified, duplicate or out-of-order history", () => {
    const m = [
      { id: "0001_a", checksum: "a".repeat(64) },
      { id: "0002_b", checksum: "b".repeat(64) },
      { id: "0003_c", checksum: "c".repeat(64) },
    ];
    assert.deepEqual(
      reconcileHistory(m, [{ id: "0001_a", checksum: "a".repeat(64) }]).pending.map((x) => x.id),
      ["0002_b", "0003_c"]
    );
    assert.throws(
      () => reconcileHistory(m, [{ id: "0009_z", checksum: "z".repeat(64) }]),
      /does not exist in this release/
    );
    assert.throws(() => reconcileHistory(m, [{ id: "0001_a", checksum: "f".repeat(64) }]), /Checksum mismatch/);
    assert.throws(
      () =>
        reconcileHistory(m, [
          { id: "0001_a", checksum: "a".repeat(64) },
          { id: "0001_a", checksum: "a".repeat(64) },
        ]),
      /Duplicate/
    );
    assert.throws(() => reconcileHistory(m, [{ id: "0002_b", checksum: "b".repeat(64) }]), /Out-of-order/);
  });

  it("only applies provably safe column type changes during adoption", () => {
    assert.equal(isLosslessTypeChange("numeric(20,4)", "numeric(20,6)"), true);
    assert.equal(isLosslessTypeChange("numeric(20,6)", "numeric(20,4)"), false, "scale decrease rounds");
    assert.equal(isLosslessTypeChange("character varying(50)", "text"), true);
    assert.equal(isLosslessTypeChange("text", "character varying(50)"), false, "explicit cast truncates");
    assert.equal(isLosslessTypeChange("integer", "bigint"), true);
    assert.equal(isLosslessTypeChange("bigint", "integer"), false);
    assert.equal(isLosslessTypeChange("integer", "character varying"), true);
    assert.equal(isLosslessTypeChange("timestamp without time zone", "timestamp with time zone"), false);
  });

  it("treats a CHECK created from source SQL and the same CHECK restored from a dump as equal", () => {
    // Exactly what pg_get_constraintdef returns for account_display_layout_node_type_check
    // on the live HMD database (created from source) and on a pg_dump restore of it.
    const source =
      "CHECK (((node_type)::text = ANY ((ARRAY['group'::character varying, 'ledger'::character varying])::text[])))";
    const dump =
      "CHECK (((node_type)::text = ANY (ARRAY[('group'::character varying)::text, ('ledger'::character varying)::text])))";
    assert.equal(canonicalExpressions(dump), source);
    assert.equal(canonicalExpressions(source), source);
    const prettySource =
      "CHECK (node_type::text = ANY (ARRAY['group'::character varying, 'ledger'::character varying]::text[]))";
    const prettyDump =
      "CHECK (node_type::text = ANY (ARRAY['group'::character varying::text, 'ledger'::character varying::text]))";
    assert.equal(canonicalExpressions(prettyDump), prettySource);
    assert.equal(
      canonicalExpressions("x = ANY (ARRAY['it''s'::character varying::text])"),
      "x = ANY (ARRAY['it''s'::character varying]::text[])"
    );
    // A different value list is still a difference.
    assert.notEqual(canonicalExpressions(prettyDump.replace("'ledger'", "'other'")), prettySource);

    const line = (def) => `constraint\tpublic.t.t_kind_check\t${JSON.stringify({ type: "c", def, validated: true })}`;
    const same = compareSnapshots([line(prettyDump)], [line(prettySource)]);
    assert.deepEqual([same.missing.length, same.changed.length, same.extra.length], [0, 0, 0]);
    const different = compareSnapshots([line(prettyDump)], [line(prettySource.replace("'ledger'", "'other'"))]);
    // Same name, different list: reported as changed, never silently accepted.
    assert.equal(different.changed.length, 1, "a changed value list must not be accepted");
    // Function bodies are compared verbatim, never canonicalised.
    const fn = (body) =>
      `function\tpublic.f()\t${JSON.stringify({ def: body, kind: "f", comment: null, publicExecute: true })}`;
    assert.equal(compareSnapshots([fn(prettyDump)], [fn(prettySource)]).changed.length, 1);
  });

  it("0007 carries main's intercompany migrations verbatim, changed only by re-run guards", () => {
    // Folded from the six date-named files kept in migrations/archive/legacy. The only
    // permitted edits are IF [NOT] EXISTS and a DROP TRIGGER IF EXISTS before each trigger.
    const normalise = (sql) =>
      sql
        .split("\n")
        .filter((l) => !/^\s*DROP TRIGGER IF EXISTS \w+ ON \S+;\s*$/.test(l))
        .join("\n")
        .replace(/ IF NOT EXISTS\b/g, "")
        .replace(/ IF EXISTS\b/g, "");
    const folded = normalise(
      readFileSync(path.join(MIGRATIONS_DIR, "0007_intercompany_container_trading.sql"), "utf8")
    );
    for (const name of [
      "20261105_001_intercompany_phase1_foundation.sql",
      "20261105_002_intercompany_phase2_import.sql",
      "20261105_003_intercompany_phase3_sync.sql",
      "20261105_004_intercompany_phase4_payments.sql",
      "20261105_005_intercompany_phase5_lifecycle.sql",
      "20261113_001_intercompany_pristine_physical_delete.sql",
    ]) {
      const original = normalise(readFileSync(path.join(MIGRATIONS_DIR, "archive/legacy", name), "utf8")).trim();
      assert.ok(folded.includes(original), `${name} is not carried verbatim in 0007`);
    }
  });

  it("adoption data checks follow PostgreSQL NULL semantics and defer checks on planned columns", () => {
    const checks = adoptionDataChecks([
      "ALTER TABLE public.t ADD COLUMN company_id integer;",
      "CREATE UNIQUE INDEX t_company_name ON public.t USING btree (company_id, name);",
      "CREATE UNIQUE INDEX t_code ON public.t USING btree (lower(code), name DESC) WHERE (active = true);",
      "CREATE UNIQUE INDEX t_strict ON public.t USING btree (code) NULLS NOT DISTINCT;",
      "ALTER TABLE public.t ADD CONSTRAINT t_pkey PRIMARY KEY (id);",
      "ALTER TABLE public.t ADD CONSTRAINT t_code_name UNIQUE (code, name);",
      "ALTER TABLE public.t ADD CONSTRAINT t_company_ck CHECK ((company_id > 0)) NOT VALID;",
    ]);
    const by = (name) => checks.filter((c) => c.statement.includes(name));
    // A planned column cannot be queried before the DDL runs: deferred to the dry run.
    assert.match(by("t_company_name")[0].deferred, /company_id/);
    assert.equal(by("t_company_name")[0].sql, undefined);
    assert.match(by("t_company_ck")[0].deferred, /company_id/);
    // Ordinary UNIQUE: keys containing NULL are distinct, so they are excluded.
    assert.match(
      by("t_code ")[0].sql,
      /WHERE \(active = true\) AND \(lower\(code\), name\) IS NOT NULL GROUP BY lower\(code\), name /
    );
    assert.match(by("t_code_name")[0].sql, /WHERE \(code, name\) IS NOT NULL GROUP BY code, name /);
    // NULLS NOT DISTINCT: NULL keys do collide, so they are counted.
    assert.doesNotMatch(by("t_strict")[0].sql, /IS NOT NULL/);
    // PRIMARY KEY: duplicates and NULL key rows both block.
    assert.equal(by("t_pkey").length, 2);
    assert.match(by("t_pkey")[1].sql, /WHERE NOT \(\(id\) IS NOT NULL\)/);
  });

  it("plan mode needs no database", () => {
    const result = runner(["plan"]);
    assert.equal(result.status, 0, result.out);
    const plan = JSON.parse(result.out);
    assert.equal(plan.databaseAccess, false);
    assert.equal(plan.migrations[0].id, "0001_baseline_schema");
  });
});
