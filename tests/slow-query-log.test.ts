/**
 * A slow statement is logged with a normalised SQL fingerprint (never a
 * parameter or literal value), its duration and the request route, whether it
 * ran on its own or inside a transaction. Runs against the real PostgreSQL in
 * DATABASE_URL when one is configured.
 */
import { Pool } from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { readDatabaseRuntimeConfig } from "../server/lib/databaseConfig";
import { logger } from "../server/lib/logger";
import { runWithRequestPerformanceContext, setRequestRoute } from "../server/lib/requestPerformanceContext";
import { fingerprintSql, logSlowQuery, timeClientQueries } from "../server/lib/slowQueryLog";
import { defined } from "@shared/defined";

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, ssl: false, max: 1 }) : null;
const dbIt = pool ? it : it.skip;

/** Run as the request logger does: inside a request context that names the route. */
function inRoute<T>(route: string, work: () => T): T {
  return runWithRequestPerformanceContext(() => {
    setRequestRoute(route);
    return work();
  });
}

afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await pool?.end();
});

function slowQueryLogs(warn: { mock: { calls: unknown[][] } }) {
  return warn.mock.calls
    .filter(([message]) => message === "Slow database query")
    .map(([, context]) => context as Record<string, unknown>);
}

describe("slow query fingerprint", () => {
  it("replaces literals, placeholders and value lists and drops comments", () => {
    expect(
      fingerprintSql(`/* load */ SELECT * FROM vouchers
        WHERE company_id = $1 AND name = 'O''Brien' AND amount > 12.50 -- filter
        AND id IN ($2, $3, $4)`)
    ).toBe("SELECT * FROM vouchers WHERE company_id = ? AND name = ? AND amount > ? AND id IN (?)");
    expect(fingerprintSql("INSERT INTO t (a, b) VALUES ($1, $2), ($3, $4), ($5, $6)")).toBe(
      "INSERT INTO t (a, b) VALUES (?)"
    );
    expect(fingerprintSql("SELECT type='x', table1 FROM t2")).toBe("SELECT type=?, table1 FROM t2");
  });

  it("logs only above the threshold and names the route", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    inRoute("GET /api/vouchers/:id", () => {
      logSlowQuery(20, 500, { text: "SELECT 1", values: [] });
      logSlowQuery(900, 500, { text: "SELECT * FROM t WHERE secret = $1", values: ["hunter2"] });
    });

    const logs = slowQueryLogs(warn);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      durationMillis: 900,
      thresholdMillis: 500,
      fingerprint: "SELECT * FROM t WHERE secret = ?",
      route: "GET /api/vouchers/:id",
    });
    expect(JSON.stringify(logs[0])).not.toContain("hunter2");
  });

  it("reads SLOW_QUERY_MS, defaults to 500 ms and still honours the old name", () => {
    expect(readDatabaseRuntimeConfig({}).slowQueryThresholdMillis).toBe(500);
    expect(readDatabaseRuntimeConfig({ SLOW_QUERY_MS: "750" }).slowQueryThresholdMillis).toBe(750);
    expect(readDatabaseRuntimeConfig({ PG_SLOW_QUERY_MS: "900" }).slowQueryThresholdMillis).toBe(900);
  });
});

describe("slow query timing on a real connection", () => {
  dbIt("names a slow statement inside a transaction without its parameter values", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const client = timeClientQueries(await defined(pool, "pool").connect(), () => 100);
    try {
      await inRoute("POST /api/vouchers", async () => {
        await client.query("BEGIN");
        await client.query("SELECT pg_sleep(0.15), $1::text AS secret", ["do-not-log-me"]);
        await client.query("SELECT 1");
        await client.query("COMMIT");
      });
    } finally {
      client.release();
    }

    const logs = slowQueryLogs(warn);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      fingerprint: "SELECT pg_sleep(?), ?::text AS secret",
      route: "POST /api/vouchers",
    });
    expect(logs[0].durationMillis).toBeGreaterThanOrEqual(100);
    expect(JSON.stringify(logs[0])).not.toContain("do-not-log-me");
  });

  dbIt("is wired into the application pool for pool.query and leased transaction clients", async () => {
    const { pool: appPool } = await import("../server/db");
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    await inRoute("GET /api/reports/:id", async () => {
      await appPool.query("SELECT pg_sleep(0.55), $1::int AS n", [41]);
      const client = await appPool.connect();
      try {
        await client.query("SELECT pg_sleep(0.55) AS leased");
      } finally {
        client.release();
      }
    });

    expect(slowQueryLogs(warn).map((log) => [log.fingerprint, log.route])).toEqual([
      ["SELECT pg_sleep(?), ?::int AS n", "GET /api/reports/:id"],
      ["SELECT pg_sleep(?) AS leased", "GET /api/reports/:id"],
    ]);
  });
});
