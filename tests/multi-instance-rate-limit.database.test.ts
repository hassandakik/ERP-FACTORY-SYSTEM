/**
 * Audit item 4.8: a rate limit is one budget across app instances.
 *
 * Two Express apps ("instance A" and "instance B"), each with its own limiter,
 * store object and connection pool, count against the same database, as two
 * app instances do. With express-rate-limit's in-memory store each instance
 * allowed the full budget; with the Postgres store the budget is shared.
 */
import express from "express";
import rateLimit, { type Store } from "express-rate-limit";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { PostgresRateLimitStore, sharedRateLimitStore } from "../server/security/postgresRateLimitStore";

const PREFIX = "multi-instance-test";
const poolA = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const poolB = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

function instance(store: Store | undefined, windowMs = 60_000) {
  const app = express();
  app.set("trust proxy", 1);
  app.post(
    "/api/auth/login",
    rateLimit({
      windowMs,
      max: 3,
      standardHeaders: true,
      legacyHeaders: false,
      ...(store ? { store } : {}),
      handler: (_req, res) => res.status(429).json({ message: "Too many login attempts." }),
    }),
    (_req, res) => res.status(401).json({ message: "Invalid credentials" })
  );
  return app;
}

async function attempts(apps: express.Express[]): Promise<number[]> {
  const statuses: number[] = [];
  for (const app of apps) {
    statuses.push((await request(app).post("/api/auth/login").set("X-Forwarded-For", "203.0.113.7")).status);
  }
  return statuses;
}

describe("rate limits across instances (audit 4.8)", () => {
  beforeEach(async () => {
    await poolA.query(`DELETE FROM rate_limit_counters WHERE key LIKE $1`, [`${PREFIX}%`]);
  });
  afterAll(async () => {
    await poolA.query(`DELETE FROM rate_limit_counters WHERE key LIKE $1`, [`${PREFIX}%`]);
    await poolA.end();
    await poolB.end();
  });

  it("gave each instance its own budget with the in-memory store (the old behaviour)", async () => {
    const a = instance(undefined);
    const b = instance(undefined);
    expect(await attempts([a, b, a, b, a, b])).toEqual([401, 401, 401, 401, 401, 401]);
  });

  it("shares one budget between instances with the Postgres store", async () => {
    const a = instance(new PostgresRateLimitStore({ prefix: PREFIX, pool: poolA }));
    const b = instance(new PostgresRateLimitStore({ prefix: PREFIX, pool: poolB }));
    expect(await attempts([a, b, a, b, a])).toEqual([401, 401, 401, 429, 429]);
    const { rows } = await poolA.query(`SELECT hits FROM rate_limit_counters WHERE key LIKE $1`, [`${PREFIX}%`]);
    expect(rows).toEqual([{ hits: 5 }]);
  });

  it("starts a new window on the database clock once the old one ends", async () => {
    const a = instance(new PostgresRateLimitStore({ prefix: PREFIX, pool: poolA }), 400);
    const b = instance(new PostgresRateLimitStore({ prefix: PREFIX, pool: poolB }), 400);
    expect(await attempts([a, b, a, b])).toEqual([401, 401, 401, 429]);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await attempts([b])).toEqual([401]);
  });

  it("uses the shared store outside tests unless memory is asked for", () => {
    expect(sharedRateLimitStore("login", { NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBeInstanceOf(
      PostgresRateLimitStore
    );
    expect(
      sharedRateLimitStore("login", { NODE_ENV: "test", RATE_LIMIT_STORE: "postgres" } as NodeJS.ProcessEnv)
    ).toBeInstanceOf(PostgresRateLimitStore);
    expect(
      sharedRateLimitStore("login", { NODE_ENV: "production", RATE_LIMIT_STORE: "memory" } as NodeJS.ProcessEnv)
    ).toBeUndefined();
    expect(sharedRateLimitStore("login", { NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBeUndefined();
  });
});
