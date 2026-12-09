/**
 * Sessions are not written on every response, and static files never reach
 * the session middleware.
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import session from "express-session";
import pg from "pg";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { buildSessionConfig } from "../server/startup/sessionMiddleware";
import { SESSION_TOUCH_INTERVAL_MS, throttleSessionTouch } from "../server/startup/sessionTouchThrottle";
import { serveProductionStaticAssets } from "../server/startup/staticServing";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;

function fakeStore() {
  const calls = { touch: 0, set: 0, destroy: 0 };
  const store = {
    touch: (_sid: string, _session: never, cb?: (error?: unknown) => void) => {
      calls.touch += 1;
      cb?.();
    },
    set: (_sid: string, _session: never, cb?: (error?: unknown) => void) => {
      calls.set += 1;
      cb?.();
    },
    destroy: (_sid: string, cb?: (error?: unknown) => void) => {
      calls.destroy += 1;
      cb?.();
    },
  };
  return { store, calls };
}

describe("session touch throttle", () => {
  it("touches a session at most once per interval", () => {
    let clock = 0;
    const { store, calls } = fakeStore();
    throttleSessionTouch(store, { now: () => clock });
    store.touch("a", undefined as never);
    store.touch("a", undefined as never);
    store.touch("b", undefined as never);
    expect(calls.touch).toBe(2);
    clock += SESSION_TOUCH_INTERVAL_MS;
    store.touch("a", undefined as never);
    expect(calls.touch).toBe(3);
  });

  it("counts a full save as a touch and forgets destroyed sessions", () => {
    let clock = 0;
    const { store, calls } = fakeStore();
    throttleSessionTouch(store, { now: () => clock });
    store.set("a", {} as never);
    store.touch("a", undefined as never);
    expect(calls.touch).toBe(0);
    store.destroy("a");
    store.touch("a", undefined as never);
    expect(calls.touch).toBe(1);
    clock += 1;
  });

  it("retries the touch on the next response when it failed", () => {
    let fail = true;
    const store = {
      touches: 0,
      touch(_sid: string, _session: never, cb?: (error?: unknown) => void) {
        this.touches += 1;
        cb?.(fail ? new Error("down") : undefined);
      },
      set: (_sid: string, _session: never, cb?: (error?: unknown) => void) => cb?.(),
      destroy: (_sid: string, cb?: (error?: unknown) => void) => cb?.(),
    };
    throttleSessionTouch(store);
    store.touch("a", undefined as never);
    fail = false;
    store.touch("a", undefined as never);
    store.touch("a", undefined as never);
    expect(store.touches).toBe(2);
  });
});

describeDatabase("PostgreSQL session store (real database)", () => {
  it("does not update the session row on every response, while the cookie keeps rolling", async () => {
    const config = buildSessionConfig();
    const store = config.store as session.Store & { close?: () => Promise<void> | void };
    const app = express();
    app.use(session(config));
    app.get("/login", (req, res) => {
      (req.session as unknown as { probe: number }).probe = 1;
      res.json({ ok: true });
    });
    app.get("/read", (_req, res) => {
      res.json({ ok: true });
    });
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const agent = request.agent(app);
      const login = await agent.get("/login");
      expect(login.status).toBe(200);
      const cookie = String(login.headers["set-cookie"]?.[0] ?? "");
      const sid = decodeURIComponent(cookie.split(";")[0].split("=")[1]).replace(/^s:/, "").split(".")[0];
      const expireOf = async () =>
        (await client.query<{ expire: Date }>("SELECT expire FROM session WHERE sid = $1", [sid])).rows[0]?.expire;
      const before = await expireOf();
      expect(before).toBeInstanceOf(Date);

      await new Promise((resolve) => setTimeout(resolve, 50));
      const read = await agent.get("/read");
      expect(read.status).toBe(200);
      expect(read.headers["set-cookie"]).toBeDefined();
      await agent.get("/read");
      // connect-pg-simple writes asynchronously after the response.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect((await expireOf())?.getTime()).toBe(before!.getTime());

      await client.query("DELETE FROM session WHERE sid = $1", [sid]);
    } finally {
      await client.end();
      await store.close?.();
    }
  });
});

describe("static files are served before the session middleware", () => {
  it("answers asset requests without running the session middleware", async () => {
    const dist = mkdtempSync(path.join(tmpdir(), "static-before-session-"));
    mkdirSync(path.join(dist, "assets"));
    writeFileSync(path.join(dist, "assets", "app-1234.js"), "console.log(1);");
    let sessionCalls = 0;
    const app = express();
    serveProductionStaticAssets(app, dist);
    app.use((_req, _res, next) => {
      sessionCalls += 1;
      next();
    });
    app.get("/api/ping", (_req, res) => {
      res.json({ ok: true });
    });

    const asset = await request(app).get("/assets/app-1234.js");
    expect(asset.status).toBe(200);
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect((await request(app).get("/assets/missing.js")).status).toBe(404);
    expect(sessionCalls).toBe(0);
    expect((await request(app).get("/api/ping")).status).toBe(200);
    expect(sessionCalls).toBe(1);
  });

  it("server/index.ts mounts the built client files before the session middleware", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../server/index.ts"), "utf8");
    const staticAt = source.indexOf("serveProductionStaticAssets(app)");
    const sessionAt = source.indexOf("app.use(sessionMiddleware)");
    expect(staticAt).toBeGreaterThan(0);
    expect(sessionAt).toBeGreaterThan(staticAt);
  });
});
