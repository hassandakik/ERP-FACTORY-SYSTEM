/**
 * Sessions are not written on every response, and static files never reach
 * the session middleware.
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import session from "express-session";
import pg from "pg";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { buildSessionConfig } from "../server/startup/sessionMiddleware";
import { SESSION_TOUCH_INTERVAL_MS, throttleSessionTouch } from "../server/startup/sessionTouchThrottle";
import { serveProductionStaticAssets, serveProductionClient } from "../server/startup/staticServing";
import { defined } from "@shared/defined";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;

function fakeStore() {
  const calls = { touch: 0, set: 0, destroy: 0 };
  const store = {
    touch: (_sid: string, _session: unknown, cb?: (error?: unknown) => void) => {
      calls.touch += 1;
      cb?.();
    },
    set: (_sid: string, _session: unknown, cb?: (error?: unknown) => void) => {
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
    store.touch("a", undefined);
    store.touch("a", undefined);
    store.touch("b", undefined);
    expect(calls.touch).toBe(2);
    clock += SESSION_TOUCH_INTERVAL_MS;
    store.touch("a", undefined);
    expect(calls.touch).toBe(3);
  });

  it("counts a full save as a touch and forgets destroyed sessions", () => {
    let clock = 0;
    const { store, calls } = fakeStore();
    throttleSessionTouch(store, { now: () => clock });
    store.set("a", {});
    store.touch("a", undefined);
    expect(calls.touch).toBe(0);
    store.destroy("a");
    store.touch("a", undefined);
    expect(calls.touch).toBe(1);
    clock += 1;
  });

  it("retries the touch on the next response when it failed", () => {
    let fail = true;
    const store = {
      touches: 0,
      touch(_sid: string, _session: unknown, cb?: (error?: unknown) => void) {
        this.touches += 1;
        cb?.(fail ? new Error("down") : undefined);
      },
      set: (_sid: string, _session: unknown, cb?: (error?: unknown) => void) => cb?.(),
      destroy: (_sid: string, cb?: (error?: unknown) => void) => cb?.(),
    };
    throttleSessionTouch(store);
    store.touch("a", undefined);
    fail = false;
    store.touch("a", undefined);
    store.touch("a", undefined);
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
      Object.assign(req.session, { probe: 1 });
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
      const before = defined(await expireOf(), "before");
      expect(before).toBeInstanceOf(Date);

      await new Promise((resolve) => setTimeout(resolve, 50));
      const read = await agent.get("/read");
      expect(read.status).toBe(200);
      expect(read.headers["set-cookie"]).toBeDefined();
      await agent.get("/read");
      // connect-pg-simple writes asynchronously after the response.
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect((await expireOf())?.getTime()).toBe(before.getTime());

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
    mkdirSync(path.join(dist, ".well-known"));
    writeFileSync(path.join(dist, ".well-known", "security.txt"), "Contact: https://example.test/report\n");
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
    // Files in a dot-directory are served, and security.txt is never cached.
    const securityTxt = await request(app).get("/.well-known/security.txt");
    expect(securityTxt.status).toBe(200);
    expect(securityTxt.text).toContain("Contact:");
    expect(securityTxt.headers["cache-control"]).toContain("no-store");
    expect(sessionCalls).toBe(0);
    expect((await request(app).get("/api/ping")).status).toBe(200);
    expect(sessionCalls).toBe(1);
  });
  it("serves database banners only, refusing leftover bundled files and retired previews", async () => {
    const dist = mkdtempSync(path.join(tmpdir(), "label-banner-priority-"));
    try {
      mkdirSync(path.join(dist, "labels"));
      writeFileSync(path.join(dist, "labels", "hmd-purple.jpg"), "old purple");
      writeFileSync(path.join(dist, "labels", "hmd-green.jpg"), "default green");
      mkdirSync(path.join(dist, "labels", "previews"));
      writeFileSync(path.join(dist, "labels", "previews", "hmd-green-preview.webp"), "old preview");
      const app = express();
      serveProductionStaticAssets(app, dist);
      app.get("/labels/hmd-:slug.jpg", (req, res, next) => {
        if (req.params.slug !== "purple") return next();
        res.type("image/jpeg").set("Cache-Control", "no-store").send(Buffer.from("uploaded purple"));
      });
      serveProductionClient(app, dist);
      const uploaded = await request(app).get("/labels/hmd-purple.jpg?t=123&banner=v3");
      expect(uploaded.status).toBe(200);
      expect(uploaded.body.toString()).toBe("uploaded purple");
      const fallback = await request(app).get("/labels/hmd-green.jpg?banner=v3");
      expect(fallback.status).toBe(404);
      expect((await request(app).get("/labels/previews/hmd-green-preview.webp")).status).toBe(404);
      expect(fallback.headers["cache-control"]).toBe("no-store");
      expect((await request(app).get("/labels/hmd-missing.jpg")).status).toBe(404);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
