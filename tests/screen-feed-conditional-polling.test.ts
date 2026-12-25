import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "@shared/defined";

vi.mock("../server/auth", () => ({
  requireAuth: (_req: Request, _res: Response, next: NextFunction) => next(),
  requireLogin: (_req: Request, _res: Response, next: NextFunction) => next(),
  requireRole: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));

vi.mock("../server/lib/permissionMiddleware", () => ({
  requireActionAccess: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));

// Frame routes now require a same-company presence/tab match. These tests are
// about conditional ETag polling, not tenant isolation, so the gate is stubbed.
vi.mock("../server/services/screenFeedTenantGate", () => ({
  assertScreenFeedTenantAccess: async () => ({ allowed: true, companyId: 1, source: "presence" }),
  setScreenFeedPresenceLookupForTests: () => undefined,
}));

vi.mock("../server/services/screenWatchAuditService", () => ({
  beginScreenWatch: async () => ({ watchId: "watch-test", started: false }),
  endScreenWatch: async () => false,
  endAllScreenWatchesForController: async () => 0,
  endAllScreenWatchesForTarget: async () => 0,
  expireStaleScreenWatches: async () => 0,
  resetScreenWatchAuditStateForTests: () => undefined,
}));

const { registerScreenFeedTransportHardening, resetScreenFeedTransportHardeningForTests } =
  await import("../server/routes/screenFeedTransportHardening");
const { registerScreenFeedRoutes } = await import("../server/routes/screenFeedRoutes");
const {
  LEGACY_SCREEN_FEED_TAB_ID,
  screenFeedCursorStore,
  screenFeedFailureStore,
  screenFeedStore,
  screenFeedStoreKey,
  watcherPollStore,
} = await import("../server/screenFeedStore");
const { restoreRemoteSupportBootDefaults, updateRemoteSupportFlags } =
  await import("../server/services/remote-support-runtime/remoteSupportRuntime");

const WATCHED_USER_ID = "employee-42";
// Fallback HTTP state is tab-addressed, and a request that names no tab
// resolves to the normalized default tab, so seed under that same key.
const FRAME_KEY = screenFeedStoreKey(WATCHED_USER_ID, undefined);

function appForWatcher() {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, {
      session: {
        userId: "1",
        username: "watcher",
        currentRole: "Manager",
        currentCompanyId: 1,
      },
    });
    next();
  });
  registerScreenFeedTransportHardening(app);
  registerScreenFeedRoutes(app);
  return app;
}

function seedFrame() {
  screenFeedStore.set(FRAME_KEY, {
    userId: WATCHED_USER_ID,
    username: "employee",
    dataUrl: "data:image/jpeg;base64,AAAABBBB",
    capturedAt: new Date("2026-09-16T12:00:00.000Z"),
    tabId: LEGACY_SCREEN_FEED_TAB_ID,
    clicks: [],
    cursor: null,
  });
}

describe("screen feed conditional polling", () => {
  beforeEach(() => {
    resetScreenFeedTransportHardeningForTests();
    restoreRemoteSupportBootDefaults("conditional-poll-test");
    screenFeedStore.clear();
    screenFeedCursorStore.clear();
    screenFeedFailureStore.clear();
    watcherPollStore.clear();
  });

  afterEach(() => {
    resetScreenFeedTransportHardeningForTests();
    restoreRemoteSupportBootDefaults("conditional-poll-test-cleanup");
    screenFeedStore.clear();
    screenFeedCursorStore.clear();
    screenFeedFailureStore.clear();
    watcherPollStore.clear();
  });

  it("returns 304 for an unchanged frame even when live transport is disabled", async () => {
    // Fast transport off is the steady-state polling fallback, so it is the
    // path that needs the bandwidth-saving validator most.
    updateRemoteSupportFlags({ screenFeedEnabled: true, fastScreenFeed: false }, "conditional-poll-test");
    seedFrame();
    const app = appForWatcher();

    const initial = await request(app).get(`/api/screen-feed/${WATCHED_USER_ID}`);

    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({ dataUrl: "data:image/jpeg;base64,AAAABBBB" });
    expect(initial.headers.etag).toMatch(/^W\/"screen-feed-/);
    expect(initial.headers["cache-control"]).toBe("private, no-cache, must-revalidate");
    expect(initial.headers.vary).toContain("Cookie");
    expect(initial.headers["x-screen-feed-transport"]).toBe("legacy-recovery");

    const revalidated = await request(app)
      .get(`/api/screen-feed/${WATCHED_USER_ID}`)
      .set("If-None-Match", initial.headers.etag);

    expect(revalidated.status).toBe(304);
    expect(revalidated.text).toBe("");
    expect(revalidated.headers.etag).toBe(initial.headers.etag);
    expect(revalidated.headers["cache-control"]).toBe("private, no-cache, must-revalidate");
  });

  it("invalidates the validator when the frame representation changes", async () => {
    seedFrame();
    const app = appForWatcher();

    const initial = await request(app).get(`/api/screen-feed/${WATCHED_USER_ID}`);
    screenFeedStore.set(FRAME_KEY, {
      ...defined(screenFeedStore.get(FRAME_KEY), "screenFeedStore.get(FRAME_KEY)"),
      dataUrl: "data:image/jpeg;base64,CCCCDDDD",
      capturedAt: new Date("2026-09-16T12:00:01.000Z"),
    });

    const refreshed = await request(app)
      .get(`/api/screen-feed/${WATCHED_USER_ID}`)
      .set("If-None-Match", initial.headers.etag);

    expect(refreshed.status).toBe(200);
    expect(refreshed.body.dataUrl).toBe("data:image/jpeg;base64,CCCCDDDD");
    expect(refreshed.headers.etag).not.toBe(initial.headers.etag);
  });
});

describe("screen feed transport hardening", () => {
  // The hardening middleware in front of stub producer/live handlers, so the
  // limits it enforces are observed on their own.
  function hardenedApp() {
    const app = express();
    app.use(express.json({ limit: "5mb" }));
    app.use((req, _res, next) => {
      Object.assign(req, { session: { userId: "producer-1" } });
      next();
    });
    registerScreenFeedTransportHardening(app);
    app.post("/api/screen-feed", (_req, res) => res.json({ ok: true }));
    app.get("/api/screen-feed/live/:userId", (_req, res) => {
      res.setHeader("Content-Type", "text/event-stream");
      res.write("retry: 3000\n\n");
      res.end();
    });
    return app;
  }
  const frame = (length: number, tabId = "tab-1") => ({ tabId, dataUrl: "d".repeat(length) });

  beforeEach(() => {
    resetScreenFeedTransportHardeningForTests();
    restoreRemoteSupportBootDefaults("hardening-test");
  });
  afterEach(() => {
    resetScreenFeedTransportHardeningForTests();
    restoreRemoteSupportBootDefaults("hardening-test-cleanup");
  });

  it("refuses oversized frames at the fast or legacy limit", async () => {
    updateRemoteSupportFlags({ screenFeedEnabled: true, fastScreenFeed: true }, "hardening-test");
    const app = hardenedApp();
    expect((await request(app).post("/api/screen-feed").send(frame(900_001))).status).toBe(413);
    expect((await request(app).post("/api/screen-feed").send(frame(900_000, "tab-2"))).status).toBe(200);

    updateRemoteSupportFlags({ screenFeedEnabled: true, fastScreenFeed: false }, "hardening-test");
    expect((await request(app).post("/api/screen-feed").send(frame(1_200_000))).status).toBe(200);
    expect((await request(app).post("/api/screen-feed").send(frame(1_500_001))).status).toBe(413);
  });

  it("pushes back on a fast producer that uploads too quickly, per tab", async () => {
    updateRemoteSupportFlags({ screenFeedEnabled: true, fastScreenFeed: true }, "hardening-test");
    const app = hardenedApp();
    expect((await request(app).post("/api/screen-feed").send(frame(10))).status).toBe(200);
    const tooSoon = await request(app).post("/api/screen-feed").send(frame(10));
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.headers["retry-after"]).toBe("1");
    expect((await request(app).post("/api/screen-feed").send(frame(10, "tab-2"))).status).toBe(200);
  });

  it("adds 2.5-4.5 s reconnect jitter to the live stream and validates the watched user id", async () => {
    const app = hardenedApp();
    const delays = new Set<number>();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const live = await request(app).get("/api/screen-feed/live/employee-42");
      const delay = Number(/retry: (\d+)/.exec(live.text)?.[1]);
      expect(delay).toBeGreaterThanOrEqual(2_500);
      expect(delay).toBeLessThanOrEqual(4_500);
      delays.add(delay);
    }
    expect(delays.size).toBeGreaterThan(1);
    const invalid = await request(app).get("/api/screen-feed/not%20valid!");
    expect([invalid.status, invalid.body.message]).toEqual([400, "Invalid watched user ID."]);
  });
});
