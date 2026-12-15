import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  criticalColumns,
  criticalIndexes,
  criticalTables,
  evaluateCriticalSchema,
} from "../server/criticalSchemaReadiness.mjs";
import { columnDefinition } from "./helpers/schemaManifest";
import { databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { defined } from "@shared/defined";

/**
 * evaluateCriticalSchema is plain JavaScript: TypeScript infers its
 * destructured `= []` defaults as `never[]`, so a snapshot is presented
 * through that inferred parameter type.
 */
type CriticalSchemaSnapshot = Parameters<typeof evaluateCriticalSchema>[0];

function completeSnapshot() {
  return {
    tables: [...criticalTables],
    columns: criticalColumns.map(([tableName, columnName]) => ({ tableName, columnName })),
    indexes: [...criticalIndexes],
  };
}

describe("critical schema readiness", () => {
  it("reports ready only when all required schema objects exist", () => {
    expect(evaluateCriticalSchema(completeSnapshot() as CriticalSchemaSnapshot)).toEqual({
      ok: true,
      missingTables: [],
      missingColumns: [],
      missingIndexes: [],
    });
  });

  it("reports the exact missing table, column, and index", () => {
    const snapshot = completeSnapshot();
    snapshot.tables = snapshot.tables.filter((tableName) => tableName !== "fiscal_period_closures");
    snapshot.columns = snapshot.columns.filter(
      ({ tableName, columnName }) => !(tableName === "voucher_entries" && columnName === "base_debit_amount")
    );
    snapshot.indexes = snapshot.indexes.filter((indexName) => indexName !== "exchange_rates_company_date_pair_unique");

    expect(evaluateCriticalSchema(snapshot as CriticalSchemaSnapshot)).toEqual({
      ok: false,
      missingTables: ["fiscal_period_closures"],
      missingColumns: ["voucher_entries.base_debit_amount"],
      missingIndexes: ["exchange_rates_company_date_pair_unique"],
    });
  });

  it("blocks readiness when a factory container JSONCargo column is absent", () => {
    const snapshot = completeSnapshot();
    snapshot.columns = snapshot.columns.filter(
      ({ tableName, columnName }) =>
        !(tableName === "factory_containers" && columnName === "json_cargo_last_checked_at")
    );

    expect(evaluateCriticalSchema(snapshot as CriticalSchemaSnapshot)).toMatchObject({
      ok: false,
      missingColumns: ["factory_containers.json_cargo_last_checked_at"],
    });
  });

  it("migrations define the factory container JSONCargo columns the gate verifies", () => {
    // Startup no longer repairs the schema; the preload order that runs the
    // read-only gate is pinned by tests/startup-preload-manifest.test.ts.
    expect(columnDefinition("factory_containers", "json_cargo_last_checked_at")?.type).toBe("timestamp with time zone");
    expect(columnDefinition("factory_containers", "json_cargo_tracking_status")?.type).toBe("text");
    expect(columnDefinition("factory_containers", "json_cargo_error")?.type).toBe("text");
  });
});

/** Start a bare HTTP server behind the runtime health guard and ask it for readiness. */
function probeReadiness(databaseUrl: string): { status: number; schemaOk: unknown } {
  const script = `
    await import("./server/runtimeHealthGuard.mjs");
    const http = await import("node:http");
    const server = http.createServer((_req, res) => res.end("app"));
    server.listen(0, "127.0.0.1", async () => {
      const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/health/ready");
      const body = await res.json();
      process.stdout.write("\\nREADINESS " + JSON.stringify({ status: res.status, schemaOk: body.database?.schema?.ok ?? null }) + "\\n");
      server.close();
      process.exit(0);
    });`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    encoding: "utf8",
    timeout: 60_000,
  });
  const line = output.split("\n").find((entry) => entry.startsWith("READINESS "));
  if (!line) throw new Error(`readiness probe printed no result:\n${output}`);
  return JSON.parse(line.slice("READINESS ".length));
}

describe("runtime readiness endpoint", () => {
  const EMPTY_DATABASE = "critical_schema_readiness_empty";
  let admin: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${EMPTY_DATABASE} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${EMPTY_DATABASE}`);
  }, 60_000);

  afterAll(async () => {
    await admin?.query(`DROP DATABASE IF EXISTS ${EMPTY_DATABASE} WITH (FORCE)`).catch(() => undefined);
    await admin?.end().catch(() => undefined);
  });

  it("is ready against the migrated schema and not ready when critical schema is missing", () => {
    expect(probeReadiness(defined(process.env.DATABASE_URL, "process.env.DATABASE_URL"))).toEqual({
      status: 200,
      schemaOk: true,
    });
    expect(
      probeReadiness(databaseUrlFor(defined(process.env.DATABASE_URL, "process.env.DATABASE_URL"), EMPTY_DATABASE))
    ).toEqual({
      status: 503,
      schemaOk: false,
    });
  }, 120_000);

  it("is the endpoint Render health-checks", () => {
    const render = parse(fs.readFileSync(path.resolve(process.cwd(), "render.yaml"), "utf8")) as {
      services: Array<{ healthCheckPath?: string }>;
    };
    const paths = render.services.map((service) => service.healthCheckPath).filter(Boolean);
    expect(paths.length).toBeGreaterThan(0);
    expect(new Set(paths)).toEqual(new Set(["/api/health/ready"]));
  });
});
