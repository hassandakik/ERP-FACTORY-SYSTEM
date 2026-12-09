/**
 * A rate-limit store shared by every app instance (audit item 4.8,
 * docs/engineering/multi-instance.md).
 *
 * express-rate-limit's default store is a per-process Map: with two instances
 * (and during every rolling deploy) a limit of 10 login attempts became 10 per
 * instance, and a restart reset it. This store keeps the fixed-window counters
 * in rate_limit_counters (migration 0066): one atomic upsert per counted
 * request, on the database clock, so the window and the count are the same
 * whichever instance answers.
 *
 * Used for the security budgets (login, privileged endpoints, authenticated
 * writes). Expired rows are removed in passing every few hundred increments.
 */
import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from "express-rate-limit";
import type { Pool } from "pg";

type CounterPool = Pick<Pool, "query">;

const CLEANUP_EVERY_INCREMENTS = 500;

export interface PostgresRateLimitStoreOptions {
  /** Distinguishes this limiter's counters from every other limiter's. */
  prefix: string;
  /** Defaults to the application pool. */
  pool?: CounterPool;
}

interface CounterRow {
  hits: number;
  reset_at: Date;
}

export class PostgresRateLimitStore implements Store {
  readonly prefix: string;
  readonly localKeys = false;
  private windowMs = 60_000;
  private increments = 0;
  private readonly injectedPool?: CounterPool;

  constructor(options: PostgresRateLimitStoreOptions) {
    this.prefix = `${options.prefix}:`;
    this.injectedPool = options.pool;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private async pool(): Promise<CounterPool> {
    if (this.injectedPool) return this.injectedPool;
    const { pool } = await import("../db");
    return pool;
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const pool = await this.pool();
    const { rows } = await pool.query<CounterRow>(
      `SELECT hits, reset_at FROM rate_limit_counters WHERE key = $1 AND reset_at > now()`,
      [this.prefix + key]
    );
    return rows[0] ? { totalHits: rows[0].hits, resetTime: new Date(rows[0].reset_at) } : undefined;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const pool = await this.pool();
    const { rows } = await pool.query<CounterRow>(
      `INSERT INTO rate_limit_counters AS c (key, hits, reset_at)
       VALUES ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
       ON CONFLICT (key) DO UPDATE
          SET hits = CASE WHEN c.reset_at <= now() THEN 1 ELSE c.hits + 1 END,
              reset_at = CASE WHEN c.reset_at <= now() THEN EXCLUDED.reset_at ELSE c.reset_at END
       RETURNING hits, reset_at`,
      [this.prefix + key, this.windowMs]
    );
    this.increments += 1;
    if (this.increments % CLEANUP_EVERY_INCREMENTS === 0) {
      pool.query(`DELETE FROM rate_limit_counters WHERE reset_at < now() - interval '1 hour'`).catch(() => undefined);
    }
    return { totalHits: rows[0].hits, resetTime: new Date(rows[0].reset_at) };
  }

  async decrement(key: string): Promise<void> {
    const pool = await this.pool();
    await pool.query(
      `UPDATE rate_limit_counters SET hits = GREATEST(hits - 1, 0) WHERE key = $1 AND reset_at > now()`,
      [this.prefix + key]
    );
  }

  async resetKey(key: string): Promise<void> {
    const pool = await this.pool();
    await pool.query(`DELETE FROM rate_limit_counters WHERE key = $1`, [this.prefix + key]);
  }
}

/**
 * The store for a security rate limiter: shared through Postgres, except when
 * RATE_LIMIT_STORE=memory, or under NODE_ENV=test without RATE_LIMIT_STORE (the
 * test suites sign in hundreds of times from one address in parallel files;
 * they keep the per-process store they always had). Undefined means
 * express-rate-limit's in-memory default.
 */
export function sharedRateLimitStore(prefix: string, env: NodeJS.ProcessEnv = process.env): Store | undefined {
  const configured = env.RATE_LIMIT_STORE;
  if (configured === "memory") return undefined;
  if (!configured && env.NODE_ENV === "test") return undefined;
  return new PostgresRateLimitStore({ prefix });
}
