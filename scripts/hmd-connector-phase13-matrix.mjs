#!/usr/bin/env node

import { createHash, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIRMATION = "CREATE_AND_DROP_DISPOSABLE_DATABASE";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const scenarios = Object.freeze([
  ["purchase-import", "tests/hmd-connector-purchase-import.database.test.ts", ["authorization", "company isolation", "replay", "rollback", "voucher totals", "multi-order allocation"]],
  ["linked-purchase-landed-cost", "tests/hmd-connector-linked-purchase.database.test.ts", ["dual-company authorization", "exact approval", "quantity-weighted charges", "replay", "concurrency", "rollback", "inventory and voucher parity"]],
  ["tracking", "tests/hmd-connector-tracking.database.test.ts", ["authorization", "company isolation", "revision conflict", "rollback"]],
  ["inventory-reads", "tests/hmd-connector-inventory-reads.database.test.ts", ["authorization", "company isolation", "bounded projections"]],
  ["stock-transfer", "tests/hmd-connector-stock-transfer.database.test.ts", ["exact approval", "location scope", "replay", "concurrency", "rollback", "inventory parity"]],
  ["stock-adjust", "tests/hmd-connector-stock-adjust.database.test.ts", ["exact approval", "company scope", "replay", "concurrency", "rollback", "voucher totals"]],
  ["adjustment-reverse", "tests/hmd-connector-adjustment-reverse.database.test.ts", ["exact approval", "original preservation", "replay", "concurrency", "rollback", "financial parity"]],
  ["container-offload", "tests/hmd-connector-container-offload.database.test.ts", ["exact approval", "company and location scope", "replay", "concurrency", "rollback", "inventory and voucher parity"]],
  ["linked-receipt-reversal", "tests/hmd-connector-linked-receipt-reversal.database.test.ts", ["dual-company authorization", "exact approval", "original preservation", "replay", "concurrency", "rollback", "GIT parity"]],
  ["periodic-reversal", "tests/hmd-connector-periodic-reversal.database.test.ts", ["liability retirement", "explicit confirmation", "replay"]],
  ["accounting-reads", "tests/hmd-connector-accounting-reads.database.test.ts", ["authorization", "company isolation", "trial-balance totals", "recorded FX"]],
  ["accounting-mutations", "tests/hmd-connector-accounting-mutations.database.test.ts", ["exact approval", "period lock", "role revocation", "replay", "concurrency", "rollback", "balanced vouchers"]],
  ["attendance", "tests/hmd-connector-attendance.database.test.ts", ["authorization", "company isolation", "role revocation", "replay", "concurrency", "rollback"]],
  ["pos-draft", "tests/hmd-connector-pos-draft.database.test.ts", ["authorization", "company and location scope", "role revocation", "replay", "concurrency", "rollback", "no posting"]],
  ["retail-stock-count-read", "tests/hmd-connector-retail-stock-count.database.test.ts", ["named permission", "company and location scope", "membership revocation", "complete bounded session", "canonical parity", "read-only state"]],
  ["retail-sale-read", "tests/hmd-connector-retail-sale.database.test.ts", ["POS and cost permissions", "company and location scope", "membership revocation", "exact sale and refund history", "data minimization", "canonical parity", "read-only state"]],
  ["financial-report", "tests/hmd-connector-financial-report.database.test.ts", ["authorization", "company isolation", "role revocation", "period and currency", "XLSX parity"]],
  ["automation-store", "tests/hmd-connector-automation-store.database.test.ts", ["authorization", "revocation disablement", "durable claims", "replay", "rollback"]],
  ["isolated-host", "tests/hmd-connector-isolated-host.database.test.ts", ["personal consent", "PKCE", "company isolation", "revocation", "scoped reads", "export rights", "journal replay after restart"]],
  ["isolated-modules", "tests/hmd-connector-modules.database.test.ts", ["module scope", "approved plans", "stock and ledger read-back"]],
]);

export function assertDisposableAdminUrl(value, confirmation) {
  if (confirmation !== CONFIRMATION) throw new Error(`Explicit ${CONFIRMATION} confirmation is required`);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("A valid PostgreSQL admin URL is required");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("PostgreSQL protocol required");
  if (!LOOPBACK.has(url.hostname)) throw new Error("Phase 13 PostgreSQL must use a loopback host");
  if (url.pathname !== "/postgres") throw new Error("Phase 13 admin database must be postgres");
  return url;
}

export function databaseUrl(admin, name) {
  if (!/^hmd_phase13_[a-z0-9_]+$/.test(name)) throw new Error("Unsafe disposable database name");
  const url = new URL(admin.toString());
  url.pathname = `/${name}`;
  return url.toString();
}

export function buildQualificationPlan(postgresMajor) {
  if (postgresMajor !== 18) throw new Error(`Phase 13 requires the reviewed PostgreSQL 18 target, received ${postgresMajor}`);
  return [
    ...scenarios.map(([id, file, claims]) => Object.freeze({
      id,
      file,
      claims: Object.freeze([...claims]),
      applicable: true,
      skipReason: null,
    })),
    Object.freeze({
      id: "report-builder-postgresql-16",
      file: null,
      claims: Object.freeze([]),
      applicable: false,
      skipReason: "PostgreSQL 16 lacks transaction_timeout used by the canonical Report Builder; it is not the reviewed deployment target, which is PostgreSQL 18.",
    }),
  ];
}

export function summarizeResults(results) {
  const summary = { passed: 0, failed: 0, skipped: 0, qualified: false };
  for (const result of results) {
    if (!(result.status in summary) || result.status === "qualified") throw new Error(`Unknown result status: ${result.status}`);
    summary[result.status] += 1;
  }
  summary.qualified = summary.failed === 0 && summary.passed > 0;
  return summary;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ...options.env },
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  return {
    status: result.status ?? 1,
    output,
    outputSha256: createHash("sha256").update(output).digest("hex"),
  };
}

function gitRevision(directory) {
  const head = run("git", ["rev-parse", "HEAD"], { cwd: directory });
  const tree = run("git", ["rev-parse", "HEAD^{tree}"], { cwd: directory });
  const dirty = run("git", ["status", "--porcelain"], { cwd: directory });
  if (head.status || tree.status || dirty.status) throw new Error(`Unable to inspect git revision at ${directory}`);
  if (dirty.output.trim()) throw new Error(`Qualification requires a clean committed checkout: ${directory}`);
  return { commit: head.output.trim(), tree: tree.output.trim() };
}

function parseArg(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

async function main() {
  if (process.env.NODE_ENV !== "test") throw new Error("NODE_ENV=test is required");
  const admin = assertDisposableAdminUrl(
    process.env.PHASE13_TEST_ADMIN_URL,
    process.env.HMD_PHASE13_CONFIRMATION
  );
  const connectorRoot = path.resolve(parseArg("--connector-root", path.join(ROOT, "..", "hmd-system-connector")));
  const outputPath = path.resolve(parseArg("--output", path.join(ROOT, "phase13-matrix-result.json")));
  const erpRevision = gitRevision(ROOT);
  const connectorRevision = gitRevision(connectorRoot);
  const name = `hmd_phase13_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminClient = new Client({ connectionString: admin.toString() });
  let created = false, periodicCreated = false;
  let modulesCreated = false;
  const modulesName = name + "_modules";
  const periodicName = name + "_periodic";
  let evidence;
  await adminClient.connect();
  try {
    const version = await adminClient.query("SELECT current_setting('server_version_num')::int AS version_num, version() AS version");
    const postgresMajor = Math.trunc(version.rows[0].version_num / 10000);
    const plan = buildQualificationPlan(postgresMajor);
    await adminClient.query(`CREATE DATABASE "${name}"`);
    created = true;
    const db = databaseUrl(admin, name);
    const startedAt = new Date().toISOString();
    const migrate = run(process.execPath, ["scripts/db/migrate.mjs", "apply"], {
      env: {
        NODE_ENV: "test",
        DATABASE_URL: db,
        MIGRATION_CONFIRMATION: "APPLY_SCHEMA_MIGRATIONS",
        PGSSLMODE: "disable",
      },
    });
    if (migrate.status !== 0) throw new Error(`Fresh migration failed (output sha256 ${migrate.outputSha256})`);
    const securitySchema = readFileSync(path.join(connectorRoot, "schema", "security-store.sql"), "utf8");
    // Migration 0133 creates these tables; tests/hmd-connector-storage.database.test.ts compares the two.
    const securitySchemaSha256 = createHash("sha256").update(securitySchema).digest("hex");
    const databaseClient = new Client({ connectionString: db });
    await databaseClient.connect();
    const migrationCount = await databaseClient.query("SELECT count(*)::int AS count FROM schema_migrations");
    await databaseClient.end();
    // Each historical cutover fixture needs its own immutable parent company.
    await adminClient.query(`CREATE DATABASE "${periodicName}" TEMPLATE "${name}"`);
    periodicCreated = true;
    // Factory HTTP fixtures seed their own parent. Keep the protected Properties enrollment intact.
    await adminClient.query(`CREATE DATABASE "${modulesName}" TEMPLATE "${name}"`);
    modulesCreated = true;
    const results = [];
    for (const scenario of plan) {
      if (!scenario.applicable) {
        results.push({ ...scenario, status: "skipped", durationMs: 0 });
        continue;
      }
      const began = Date.now();
      const target = scenario.id === "periodic-reversal" ? periodicName :
        scenario.id === "isolated-modules" ? modulesName : name;
      const executed = run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", scenario.file], {
        env: { NODE_ENV: "test", DATABASE_URL: databaseUrl(admin, target), PGSSLMODE: "disable" },
      });
      const status = executed.status === 0 ? "passed" : "failed";
      process.stdout.write(`${status.toUpperCase()} ${scenario.id} (${Date.now() - began} ms)\n`);
      results.push({
        ...scenario,
        status,
        durationMs: Date.now() - began,
        command: `node node_modules/vitest/vitest.mjs run ${scenario.file}`,
        outputSha256: executed.outputSha256,
        failureTail: status === "failed" ? executed.output.split("\n").slice(-30).join("\n") : null,
      });
    }
    evidence = {
      schemaVersion: 1,
      scope: "HMD connector canonical PostgreSQL integration matrix; not whole-repository certification",
      startedAt,
      finishedAt: new Date().toISOString(),
      revisions: { erp: erpRevision, connector: connectorRevision },
      database: {
        engine: "PostgreSQL",
        major: postgresMajor,
        version: version.rows[0].version,
        disposable: true,
        loopback: true,
        migrationsApplied: migrationCount.rows[0].count,
        migrationOutputSha256: migrate.outputSha256,
        connectorSecuritySchemaSha256: securitySchemaSha256,
      },
      execution: { serial: true, syntheticFixturesOnly: true, productionAccess: false },
      results,
      summary: summarizeResults(results),
    };
    writeFileSync(outputPath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 });
    process.stdout.write(`Evidence: ${outputPath}\n${JSON.stringify(evidence.summary)}\n`);
  } finally {
    if (modulesCreated) await adminClient.query(`DROP DATABASE IF EXISTS "${modulesName}" WITH (FORCE)`);
    if (periodicCreated) await adminClient.query(`DROP DATABASE IF EXISTS "${periodicName}" WITH (FORCE)`);
    if (created) await adminClient.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await adminClient.end();
  }
  if (!evidence?.summary.qualified) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
