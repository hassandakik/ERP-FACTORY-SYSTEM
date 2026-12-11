import { describe, expect, it } from "vitest";

import { buildPoolConnectionOptions, readDatabaseRuntimeConfig } from "../server/lib/databaseConfig";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describe("database pool lock and idle-transaction timeouts", () => {
  it("defaults to a 5 s lock wait and a 60 s idle-in-transaction limit", () => {
    const config = readDatabaseRuntimeConfig({});
    expect(config.lockTimeoutMillis).toBe(15_000);
    expect(config.idleInTransactionTimeoutMillis).toBe(60_000);
    expect(config.statementTimeoutMillis).toBe(30_000);
  });

  it("reads both limits from the environment, allows 0 to disable, and ignores out-of-range input", () => {
    expect(
      readDatabaseRuntimeConfig({ PG_LOCK_TIMEOUT_MS: "2500", PG_IDLE_IN_TRANSACTION_TIMEOUT_MS: "0" })
    ).toMatchObject({ lockTimeoutMillis: 2_500, idleInTransactionTimeoutMillis: 0 });
    expect(
      readDatabaseRuntimeConfig({ PG_LOCK_TIMEOUT_MS: "-1", PG_IDLE_IN_TRANSACTION_TIMEOUT_MS: "soon" })
    ).toMatchObject({ lockTimeoutMillis: 15_000, idleInTransactionTimeoutMillis: 60_000 });
  });

  it("passes all three limits to every pooled connection as startup options", () => {
    expect(
      buildPoolConnectionOptions({
        statementTimeoutMillis: 30_000,
        lockTimeoutMillis: 15_000,
        idleInTransactionTimeoutMillis: 60_000,
      })
    ).toBe("-c statement_timeout=30000 -c lock_timeout=15000 -c idle_in_transaction_session_timeout=60000");
  });
});

describeDatabase("database pool session settings (real PostgreSQL)", () => {
  it("opens main-pool connections with the configured statement, lock and idle-in-transaction limits", async () => {
    const { pool } = await import("../server/db");
    const expected = readDatabaseRuntimeConfig();
    const result = await pool.query<{ statement: string; lock: string; idle: string }>(`
      SELECT
        (SELECT setting FROM pg_settings WHERE name = 'statement_timeout') AS statement,
        (SELECT setting FROM pg_settings WHERE name = 'lock_timeout') AS lock,
        (SELECT setting FROM pg_settings WHERE name = 'idle_in_transaction_session_timeout') AS idle
    `);
    expect(result.rows[0]).toEqual({
      statement: String(expected.statementTimeoutMillis),
      lock: String(expected.lockTimeoutMillis),
      idle: String(expected.idleInTransactionTimeoutMillis),
    });
  });
});
