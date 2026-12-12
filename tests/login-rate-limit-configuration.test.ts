/**
 * The login flood guard's budget is production policy, and it is also the
 * thing that made the browser smoke suites flaky: they sign in repeatedly from
 * one CI address, the Phase 9 language sweep alone spending nine of the ten
 * attempts because it launches a fresh browser per language x viewport. Once
 * the budget ran out every later sign-in returned 429, and the suites — which
 * did not inspect the sign-in response — waited out their full timeout against
 * an app that was never going to render.
 *
 * These tests drive the real login route on a bare Express app: the production
 * default is still ten attempts per fifteen minutes per client address, unusable
 * values fall back to it, and the budget is tunable so a disposable single-tenant
 * runner can raise it without production moving.
 */
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const ENV_KEYS = ["LOGIN_RATE_LIMIT_MAX", "LOGIN_RATE_LIMIT_WINDOW_MS"] as const;
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.resetModules();
});

/** A fresh login route whose limiter reads the environment as it is now. */
async function loginApp(env: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {}) {
  for (const key of ENV_KEYS) {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  vi.resetModules();
  const { registerCoreAuthRoutes } = await import("../server/routes/auth/coreAuthRoutes");
  const app = express();
  // Production trusts exactly one proxy hop (server/index.ts).
  app.set("trust proxy", 1);
  app.use(express.json());
  registerCoreAuthRoutes(app);
  return app;
}

let address = 0;
/** Sends empty sign-ins (answered 400 by the handler) from one address until the limiter refuses. */
async function attemptsBeforeRefusal(app: express.Express, limit = 30) {
  const ip = `10.250.${Math.floor(++address / 250)}.${address % 250}`;
  for (let attempt = 1; attempt <= limit; attempt += 1) {
    const res = await request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send({});
    if (res.status === 429) {
      expect(res.body.message).toBe("Too many login attempts. Please try again later.");
      return { allowed: attempt - 1, reset: Number(res.headers["ratelimit-reset"]) };
    }
    expect(res.status).toBe(400);
  }
  return { allowed: limit, reset: Number.NaN };
}

describe("login rate limit configuration", () => {
  it("allows ten attempts per address per fifteen minutes by default", async () => {
    const app = await loginApp();
    const first = await attemptsBeforeRefusal(app);
    expect(first.allowed).toBe(10);
    expect(first.reset).toBeGreaterThan(14 * 60);
    expect(first.reset).toBeLessThanOrEqual(15 * 60);
    // Another client address has its own budget.
    expect((await attemptsBeforeRefusal(app)).allowed).toBe(10);
  });

  it("keys on the address the trusted proxy saw, not a client-written X-Forwarded-For entry", async () => {
    const app = await loginApp({ LOGIN_RATE_LIMIT_MAX: "3", LOGIN_RATE_LIMIT_WINDOW_MS: "60000" });
    const proxySeen = "10.251.0.9";
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      // A new invented left-most entry on every attempt; the proxy appends the real address.
      const res = await request(app)
        .post("/api/auth/login")
        .set("X-Forwarded-For", `198.51.100.${attempt}, ${proxySeen}`)
        .send({});
      statuses.push(res.status);
    }
    expect(statuses).toEqual([400, 400, 400, 429, 429]);
  });

  it("falls back to the production budget for empty and unusable values", async () => {
    for (const value of ["", "not-a-number", "0", "-5"]) {
      const app = await loginApp({ LOGIN_RATE_LIMIT_MAX: value, LOGIN_RATE_LIMIT_WINDOW_MS: value });
      const result = await attemptsBeforeRefusal(app);
      expect(result.allowed, `LOGIN_RATE_LIMIT_MAX=${JSON.stringify(value)}`).toBe(10);
      expect(result.reset).toBeGreaterThan(14 * 60);
    }
  });

  it("accepts a different budget and window, so a CI runner can sign in repeatedly", async () => {
    const app = await loginApp({ LOGIN_RATE_LIMIT_MAX: "3", LOGIN_RATE_LIMIT_WINDOW_MS: "60000" });
    const result = await attemptsBeforeRefusal(app);
    expect(result.allowed).toBe(3);
    expect(result.reset).toBeLessThanOrEqual(60);
  });

  it("documents both variables so verify-env-documentation keeps them visible", async () => {
    const { readFile } = await import("node:fs/promises");
    const example = await readFile(".env.example", "utf8");

    expect(example).toContain("LOGIN_RATE_LIMIT_MAX");
    expect(example).toContain("LOGIN_RATE_LIMIT_WINDOW_MS");
  });

  it("raises the budget for the browser smoke runner in UI Quality", async () => {
    const { readFile } = await import("node:fs/promises");
    const workflow = await readFile(".github/workflows/pr-checks.yml", "utf8");

    // The suites sign in far more often than the production budget allows, and
    // the two API_RATE_LIMIT_* overrides already there do not cover this
    // limiter.
    expect(workflow).toMatch(/LOGIN_RATE_LIMIT_MAX: "100000"/);
  });
});
