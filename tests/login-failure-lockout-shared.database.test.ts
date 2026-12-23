/**
 * The per-username sign-in lockout is one count across app instances and
 * survives a restart: it lives in rate_limit_counters, not in process memory.
 *
 * Two lockout objects with their own connection pools stand in for two app
 * instances; a third, created after the first two are gone, stands in for a
 * restarted process.
 */
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildLoginFailureLockout,
  createLoginFailureLockout,
  createPostgresLoginFailureLockout,
  withMemoryFallback,
} from "../server/security/loginFailureLockout";

const options = { maxFailures: 3, windowMs: 60_000, lockMs: 120_000 };
const poolA = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const poolB = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

async function clearLockoutRows() {
  await poolA.query(`DELETE FROM rate_limit_counters WHERE key LIKE 'login-lockout:%'`);
}

describe("shared login lockout (rate_limit_counters)", () => {
  beforeEach(clearLockoutRows);
  afterAll(async () => {
    await clearLockoutRows();
    await poolA.end();
    await poolB.end();
  });

  it("counts failures from every instance against one budget", async () => {
    const a = createPostgresLoginFailureLockout({ ...options, pool: poolA });
    const b = createPostgresLoginFailureLockout({ ...options, pool: poolB });

    await a.recordFailure("Erin");
    await b.recordFailure("erin ");
    expect(await a.remainingLockMs("erin")).toBe(0);
    await a.recordFailure("ERIN");

    const remainingOnB = await b.remainingLockMs("erin");
    expect(remainingOnB).toBeGreaterThan(110_000);
    expect(remainingOnB).toBeLessThanOrEqual(120_000);
    expect(await b.remainingLockMs("frank")).toBe(0);
  });

  it("keeps the lock after a restart and clears it on a successful sign-in", async () => {
    const before = createPostgresLoginFailureLockout({ ...options, pool: poolA });
    for (let attempt = 0; attempt < options.maxFailures; attempt += 1) await before.recordFailure("grace");

    const restarted = createPostgresLoginFailureLockout({ ...options, pool: poolB });
    expect(await restarted.remainingLockMs("grace")).toBeGreaterThan(0);

    await restarted.recordSuccess("grace");
    expect(await before.remainingLockMs("grace")).toBe(0);
  });

  it("stores a hash of the username, never the typed name", async () => {
    const lockout = createPostgresLoginFailureLockout({ ...options, pool: poolA });
    await lockout.recordFailure("heidi@example.test");
    const { rows } = await poolA.query<{ key: string }>(
      `SELECT key FROM rate_limit_counters WHERE key LIKE 'login-lockout:%'`
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toMatch(/^login-lockout:fail:[0-9a-f]{64}$/);
    expect(rows[0].key).not.toContain("heidi");
  });

  it("uses the shared store outside tests unless RATE_LIMIT_STORE=memory", async () => {
    const first = buildLoginFailureLockout({ NODE_ENV: "production", DATABASE_URL: process.env.DATABASE_URL });
    for (let attempt = 0; attempt < 10; attempt += 1) await first.recordFailure("ivan");
    const second = buildLoginFailureLockout({ NODE_ENV: "production", DATABASE_URL: process.env.DATABASE_URL });
    expect(await second.remainingLockMs("ivan")).toBeGreaterThan(0);

    const memoryOnly = buildLoginFailureLockout({ NODE_ENV: "production", RATE_LIMIT_STORE: "memory" });
    expect(await memoryOnly.remainingLockMs("ivan")).toBe(0);
  });
});

describe("withMemoryFallback", () => {
  const failing = {
    remainingLockMs: async () => {
      throw new Error("database down");
    },
    recordFailure: async () => {
      throw new Error("database down");
    },
    recordSuccess: async () => {
      throw new Error("database down");
    },
  };

  it("still locks the account in this process when the database cannot answer", async () => {
    const errors: unknown[] = [];
    // A fixed clock: on the real one a millisecond can pass before the lock is read.
    const memory = createLoginFailureLockout({ ...options, now: () => 0 });
    const lockout = withMemoryFallback(failing, memory, (error) => errors.push(error));
    for (let attempt = 0; attempt < options.maxFailures; attempt += 1) await lockout.recordFailure("judy");
    expect(await lockout.remainingLockMs("judy")).toBe(options.lockMs);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("honours a lock held by the shared store even when this process has none", async () => {
    const shared = { ...failing, remainingLockMs: async () => 5_000 };
    const lockout = withMemoryFallback(shared, createLoginFailureLockout(options));
    expect(await lockout.remainingLockMs("kim")).toBe(5_000);
  });
});
