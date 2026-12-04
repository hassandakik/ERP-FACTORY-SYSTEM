import { randomUUID } from "node:crypto";
import { Client, escapeIdentifier } from "pg";
import { expect, it, vi } from "vitest";
import { applyMigrations, databaseUrlFor } from "./helpers/migrateDisposableDatabase.mjs";
import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";

// Independent transactions must be able to see committed fixtures and race
// for the same physical piece. A rollback-only, single-client fixture cannot
// exercise this. Drop the isolated database, including immutable journals.
it("submits, offloads and sells the last sack piece exactly once under contention", async () => {
  const serverUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!serverUrl) throw new Error("A PostgreSQL test database is required");
  const name = "sack_race_" + randomUUID().replaceAll("-", "");
  const target = databaseUrlFor(serverUrl, name);
  const admin = new Client({ connectionString: serverUrl, ssl: resolveDatabaseSsl(serverUrl) });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
    try {
      applyMigrations(target);
      vi.stubEnv("DATABASE_URL", target);
      vi.stubEnv("TEST_DATABASE_URL", target);
      vi.resetModules();
      const { pool } = await import("../server/db");
      try {
        expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe(name);
        const { exerciseSackContention } = await import("./helpers/exerciseSackContention");
        await exerciseSackContention();
      } finally {
        await pool.end();
      }
    } finally {
      vi.unstubAllEnvs();
      await admin.query(`DROP DATABASE ${escapeIdentifier(name)}`);
    }
  } finally {
    await admin.end();
  }
}, 120_000);
