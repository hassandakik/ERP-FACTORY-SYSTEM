/**
 * Per-username sign-in failure counter. The address limiter on
 * POST /api/auth/login stops one client hammering the endpoint; this stops a
 * distributed guess against one account, which the address limiter cannot see.
 *
 * Unknown usernames are counted exactly like real ones so the lock itself
 * does not reveal which usernames exist. A successful sign-in clears the
 * count. In production the count lives in Postgres (rate_limit_counters), so
 * it is shared by every instance and survives restarts; the in-memory counter
 * below is used in tests and as the fallback when the database cannot answer.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { logger } from "../lib/logger";

export interface LoginFailureLockoutOptions {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
  maxTrackedUsernames?: number;
  now?: () => number;
}

interface FailureEntry {
  failures: number;
  windowStartedAt: number;
  lockedUntil: number;
}

export interface LoginFailureLockout {
  /** Milliseconds left on the account's lock, or 0 when it may try to sign in. */
  remainingLockMs(username: string): number;
  /** Counts a failure; true when this failure started a lock. */
  recordFailure(username: string): boolean;
  recordSuccess(username: string): void;
}

export const LOGIN_LOCKOUT_MAX_FAILURES = 10;
export const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000;

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function createLoginFailureLockout(options: LoginFailureLockoutOptions): LoginFailureLockout {
  const now = options.now ?? Date.now;
  const maxTracked = options.maxTrackedUsernames ?? 10_000;
  const entries = new Map<string, FailureEntry>();

  const isExpired = (entry: FailureEntry, at: number) =>
    entry.lockedUntil <= at && at - entry.windowStartedAt >= options.windowMs;

  const prune = (at: number) => {
    for (const [key, entry] of entries) if (isExpired(entry, at)) entries.delete(key);
    // Still full of live entries: drop the oldest windows rather than grow without bound.
    while (entries.size >= maxTracked) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  };

  return {
    remainingLockMs(username) {
      const entry = entries.get(normalizeUsername(username));
      if (!entry) return 0;
      return Math.max(0, entry.lockedUntil - now());
    },
    recordFailure(username) {
      const key = normalizeUsername(username);
      const at = now();
      let entry = entries.get(key);
      if (!entry || at - entry.windowStartedAt >= options.windowMs) {
        if (!entry && entries.size >= maxTracked) prune(at);
        entry = { failures: 0, windowStartedAt: at, lockedUntil: entry?.lockedUntil ?? 0 };
        entries.set(key, entry);
      }
      entry.failures += 1;
      if (entry.failures < options.maxFailures) return false;
      entry.lockedUntil = at + options.lockMs;
      entry.failures = 0;
      entry.windowStartedAt = at;
      return true;
    },
    recordSuccess(username) {
      entries.delete(normalizeUsername(username));
    },
  };
}

/** The lockout as the login route uses it: the shared store answers asynchronously. */
export interface SharedLoginFailureLockout {
  remainingLockMs(username: string): Promise<number>;
  /** Counts a failure; true when this failure started a lock. */
  recordFailure(username: string): Promise<boolean>;
  recordSuccess(username: string): Promise<void>;
}

type LockoutPool = Pick<Pool, "query">;

/** Counter keys hold a hash, never the typed username, and stay a fixed length. */
function lockoutKey(kind: "fail" | "lock", username: string): string {
  const digest = createHash("sha256").update(normalizeUsername(username)).digest("hex");
  return `login-lockout:${kind}:${digest}`;
}

/**
 * The same lockout kept in rate_limit_counters (migration 0071), so every app
 * instance sees one count and a restart or deploy does not wipe it. A failure
 * counter row lives for the window; reaching the budget writes a lock row whose
 * reset_at is the end of the lock. Times come from the database clock.
 */
export function createPostgresLoginFailureLockout(
  options: Omit<LoginFailureLockoutOptions, "now" | "maxTrackedUsernames"> & { pool?: LockoutPool }
): SharedLoginFailureLockout {
  const pool = async (): Promise<LockoutPool> => {
    if (options.pool) return options.pool;
    const { pool: appPool } = await import("../db");
    return appPool;
  };

  return {
    async remainingLockMs(username) {
      const { rows } = await (
        await pool()
      ).query<{ remaining_ms: string | number }>(
        `SELECT GREATEST(0, CEIL(EXTRACT(EPOCH FROM (reset_at - now())) * 1000)) AS remaining_ms
           FROM rate_limit_counters WHERE key = $1 AND reset_at > now()`,
        [lockoutKey("lock", username)]
      );
      return rows[0] ? Number(rows[0].remaining_ms) : 0;
    },
    async recordFailure(username) {
      const db = await pool();
      const failKey = lockoutKey("fail", username);
      const { rows } = await db.query<{ hits: number }>(
        `INSERT INTO rate_limit_counters AS c (key, hits, reset_at)
         VALUES ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
         ON CONFLICT (key) DO UPDATE
            SET hits = CASE WHEN c.reset_at <= now() THEN 1 ELSE c.hits + 1 END,
                reset_at = CASE WHEN c.reset_at <= now() THEN EXCLUDED.reset_at ELSE c.reset_at END
         RETURNING hits`,
        [failKey, options.windowMs]
      );
      if (Number(rows[0]?.hits ?? 0) < options.maxFailures) return false;
      await db.query(
        `INSERT INTO rate_limit_counters (key, hits, reset_at)
         VALUES ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
         ON CONFLICT (key) DO UPDATE SET hits = 1, reset_at = EXCLUDED.reset_at`,
        [lockoutKey("lock", username), options.lockMs]
      );
      await db.query(`DELETE FROM rate_limit_counters WHERE key = $1`, [failKey]);
      return true;
    },
    async recordSuccess(username) {
      await (
        await pool()
      ).query(`DELETE FROM rate_limit_counters WHERE key = ANY($1::text[])`, [
        [lockoutKey("fail", username), lockoutKey("lock", username)],
      ]);
    },
  };
}

/**
 * Wraps the in-memory lockout so the route has one interface whichever store
 * backs it.
 */
function asShared(lockout: LoginFailureLockout): SharedLoginFailureLockout {
  return {
    remainingLockMs: async (username) => lockout.remainingLockMs(username),
    recordFailure: async (username) => lockout.recordFailure(username),
    recordSuccess: async (username) => lockout.recordSuccess(username),
  };
}

/**
 * The shared store, with the in-memory lockout as its fallback: if the
 * database cannot answer, failures are still counted in this process rather
 * than not at all, and a lock either store holds is honoured.
 */
export function withMemoryFallback(
  shared: SharedLoginFailureLockout,
  memory: LoginFailureLockout,
  onError: (error: unknown) => void = () => undefined
): SharedLoginFailureLockout {
  return {
    async remainingLockMs(username) {
      const local = memory.remainingLockMs(username);
      try {
        return Math.max(local, await shared.remainingLockMs(username));
      } catch (error) {
        onError(error);
        return local;
      }
    },
    async recordFailure(username) {
      // The shared store decides when it answers; the process count otherwise.
      const lockedHere = memory.recordFailure(username);
      try {
        return await shared.recordFailure(username);
      } catch (error) {
        onError(error);
        return lockedHere;
      }
    },
    async recordSuccess(username) {
      memory.recordSuccess(username);
      try {
        await shared.recordSuccess(username);
      } catch (error) {
        onError(error);
      }
    },
  };
}

const LOCKOUT_OPTIONS = {
  maxFailures: LOGIN_LOCKOUT_MAX_FAILURES,
  windowMs: LOGIN_LOCKOUT_WINDOW_MS,
  lockMs: LOGIN_LOCKOUT_DURATION_MS,
};

/**
 * Same store rule as sharedRateLimitStore: Postgres unless RATE_LIMIT_STORE=memory,
 * or under NODE_ENV=test without RATE_LIMIT_STORE.
 */
export function buildLoginFailureLockout(env: NodeJS.ProcessEnv = process.env): SharedLoginFailureLockout {
  const memory = createLoginFailureLockout(LOCKOUT_OPTIONS);
  const configured = env.RATE_LIMIT_STORE;
  if (configured === "memory" || (!configured && env.NODE_ENV === "test")) return asShared(memory);
  return withMemoryFallback(createPostgresLoginFailureLockout(LOCKOUT_OPTIONS), memory, (error) =>
    logger.warn("[Auth] Shared login lockout unavailable; counting in this process only.", {
      error: error instanceof Error ? error.message : String(error),
    })
  );
}

export const loginFailureLockout = buildLoginFailureLockout();
