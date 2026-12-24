/**
 * The shared HTTP layer that shrinks, meters and caches replies: the compact
 * wire format (round-tripped through the browser's own decoder), barcode
 * images, the bandwidth ranking and the read cache's size limits.
 */
import { EventEmitter } from "node:events";

import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { operationalPhase4BandwidthWireInternals } from "../client/src/lib/operationalBandwidthFetch";
import { __bandwidthDebugTesting, bandwidthDebugMiddleware } from "../server/middleware/bandwidthDebug";
import { registerErrorHandler } from "../server/middleware/errorHandler";
import { operationalBandwidthCompactResponse } from "../server/middleware/operationalBandwidthCompactResponse";
import { privilegedRequestBudget } from "../server/middleware/privilegedEndpointSecurity";
import { recordDuration, metrics, resetRequestMetricsForTests } from "../server/middleware/requestLoggerHelpers";
import { renderBarcodeSvg } from "../server/routes/barcodeImageBandwidthMiddleware";
import { ReadMicrocacheStore } from "../server/routes/performance/readMicrocacheStore";

function compactApp(payload: unknown, path: string, before?: express.RequestHandler) {
  const app = express();
  if (before) app.use(before);
  app.use(operationalBandwidthCompactResponse);
  app.get(path, (_req, res) => {
    res.json(payload);
  });
  return (profile?: string) => {
    const get = request(app).get(path).set("x-erp-compact-response", "v1");
    return profile ? get.set("x-erp-response-profile", profile) : get;
  };
}

const decode = (body: { v: unknown; d: string[] }) =>
  operationalPhase4BandwidthWireInternals.decodeValue(body.v, body.d);

describe("the compact wire format", () => {
  const long = "Ladies summer dresses, first grade";
  const history = "/api/factory/waste-dispatch/history";

  it("round-trips every shape and repeats a long text only once", async () => {
    const payload = {
      same: [
        { id: 1, category: long, note: "~tilde", seen: null },
        { id: 2, category: long, note: "abc", seen: true },
        { id: 3, category: long, note: "~~two", seen: 1.5 },
      ],
      fewerKeys: [{ a: 1, b: 2 }, { a: 1 }],
      otherKeys: [{ a: 1 }, { b: 1 }],
      single: [{ a: long }],
      mixed: [1, { a: "~x" }, ["y"]],
    };
    const res = await compactApp(payload, history)();
    expect(res.headers["x-erp-compact-response"]).toBe("v1");
    expect(res.body.d).toEqual([long]);
    expect(res.text.split(long)).toHaveLength(2);
    expect(res.body.v.same["~a"][0]).toEqual(["id", "category", "note", "seen"]);
    expect(decode(res.body)).toEqual(payload);
  });

  it("keeps the other Vary values, whether one header or several", async () => {
    const vary = async (value: string | string[]) =>
      (
        await compactApp({ ok: true }, history, (_req, res, next) => {
          res.setHeader("Vary", value);
          next();
        })("some-profile")
      ).headers.vary;
    expect(await vary("Origin, , Accept")).toBe("Origin, Accept, x-erp-compact-response, x-erp-response-profile");
    expect(await vary(["Origin", "Cookie"])).toBe("Origin, Cookie, x-erp-compact-response, x-erp-response-profile");
  });

  it("sends each page only the fields it shows", async () => {
    const bale = { id: 7, referenceNumber: "R7", productName: "Shirts", weightKg: "45", totalCost: "90", secret: "x" };
    const waste = compactApp({ bales: [bale, null], categories: [long] }, "/api/factory/waste-dispatch/bales");
    expect(decode((await waste("waste-dispatch-page-v1")).body)).toEqual({
      bales: [{ id: 7, referenceNumber: "R7", productName: "Shirts", weightKg: "45", totalCost: "90" }, null],
    });
    expect(decode((await waste()).body)).toEqual({ bales: [bale, null], categories: [long] });
    const noBales = compactApp({ message: "none" }, "/api/factory/waste-dispatch/bales");
    expect(decode((await noBales("waste-dispatch-page-v1")).body)).toEqual({ bales: [] });

    const dispatches = compactApp([{ id: 1, notes: "n", createdBy: "x", bales: [bale, 5] }, { id: 2 }, "odd"], history);
    expect(decode((await dispatches("waste-dispatch-page-v1")).body)).toEqual([
      {
        id: 1,
        notes: "n",
        bales: [{ id: 7, referenceNumber: "R7", productName: "Shirts", weightKg: "45", totalCost: "90" }, 5],
      },
      { id: 2 },
      "odd",
    ]);

    const inventory = compactApp([{ id: 1, referenceNumbers: ["R1"] }, 3], "/api/factory/location-inventory/12");
    expect(decode((await inventory("location-inventory-summary-v1")).body)).toEqual([{ id: 1 }, 3]);

    const order = compactApp({ id: 4, lines: [1], charges: [2], bales: [3] }, "/api/factory/customer-orders/4");
    expect(decode((await order("loading-order-state-v1")).body)).toEqual({ id: 4, bales: [3] });
  });

  it("leaves refusals, empty replies and other endpoints as plain JSON", async () => {
    const refusal = await compactApp({ message: "Not found" }, history, (_req, res, next) => {
      res.status(404);
      next();
    })();
    expect(refusal.body).toEqual({ message: "Not found" });
    expect((await compactApp(null, history)()).body).toBeNull();
    const other = await compactApp({ a: 1 }, "/api/factory/suppliers")();
    expect(other.body).toEqual({ a: 1 });
    expect(other.headers["x-erp-compact-response"]).toBeUndefined();
  });
});

describe("the bandwidth ranking", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.BANDWIDTH_DEBUG = "true";
    process.env.BANDWIDTH_DEBUG_THRESHOLD_KB = "1";
    __bandwidthDebugTesting.clear();
  });
  afterEach(() => {
    process.env = { ...saved };
    __bandwidthDebugTesting.clear();
  });

  function meteredApp() {
    const app = express();
    app.use(bandwidthDebugMiddleware);
    app.use((req, _res, next) => {
      const company = req.get("x-test-company");
      if (company) Object.assign(req, { session: { currentCompanyId: Number(company) } });
      next();
    });
    app.get("/api/items/:id", (req, res) => {
      const cache = req.get("x-test-cache");
      if (cache) res.setHeader("X-ERP-Read-Cache", cache);
      res.status(Number(req.get("x-test-status") ?? 200));
      res.write("ab");
      res.write(Buffer.from("cd"));
      res.end(Number(req.params.id) > 1 ? "x".repeat(2000) : undefined);
    });
    const router = express.Router();
    router.get("/list", (_req, res) => {
      res.send("abcde");
    });
    app.use("/api/nested", router);
    app.get("/assets/index-DdXDEvCM.js", (_req, res) => {
      res.send("y".repeat(3000));
    });
    app.get("/plain", (_req, res) => {
      res.send("page");
    });
    return app;
  }

  it("counts bytes, statuses, cache outcomes, companies and pages per endpoint", async () => {
    const app = meteredApp();
    const get = (id: number, headers: Record<string, string>) => request(app).get(`/api/items/${id}`).set(headers);
    await get(1, { "x-test-cache": "HIT", "x-test-company": "9", "x-erp-page": "/stock" });
    await get(2, { "x-test-cache": "MISS", referer: "http://erp.local/accounts?x=1" });
    await get(1, { "x-test-status": "503" });
    await get(1, { "x-test-status": "404", "x-test-cache": "COALESCED" });
    await request(app).get("/api/nested/list");
    await request(app).get("/assets/index-DdXDEvCM.js");
    process.env.BANDWIDTH_DEBUG_ENDPOINT_WINDOW_BUDGET_MB = "0.001";
    process.env.BANDWIDTH_DEBUG_API_WINDOW_BUDGET_MB = "0.001";
    process.env.BANDWIDTH_DEBUG_STATIC_WINDOW_BUDGET_MB = "0.001";
    __bandwidthDebugTesting.emitRanking();

    const snapshot = __bandwidthDebugTesting.getBandwidthDiagnosticSnapshot();
    expect(snapshot.ranked.map((row) => row.path)).toEqual(["/api/items/:id", "/api/nested/list"]);
    expect(snapshot.ranked[0]).toMatchObject({
      requests: 4,
      errors: 1,
      status200: 2,
      status304: 0,
      otherStatuses: 2,
      cacheHits: 2,
      cacheMisses: 1,
      totalResponseBytes: 2016,
      maxResponseBytes: 2004,
      companyContexts: ["9"],
      pageContexts: ["/accounts", "/stock"],
    });
    expect(snapshot.totalStaticAssetResponseBytes).toBe(3000);
    expect(snapshot.violations.map((violation) => violation.code)).toEqual([
      "api_bandwidth_budget_exceeded",
      "static_bandwidth_budget_exceeded",
      "api_endpoint_bandwidth_budget_exceeded",
      "static_asset_bandwidth_budget_exceeded",
    ]);
  });

  it("ranks equal byte counts by request count and reports nothing for pages alone", async () => {
    const app = meteredApp();
    await request(app).get("/plain");
    __bandwidthDebugTesting.emitRanking();
    expect(__bandwidthDebugTesting.getBandwidthDiagnosticSnapshot().generatedAt).toBeNull();
    await request(app).get("/api/items/1").set("x-test-status", "304");
    await request(app).get("/api/missing/12/0f8fad5b-d9cb-469f-a165-70867728950e");
    __bandwidthDebugTesting.emitRanking();
    const { ranked, violations } = __bandwidthDebugTesting.getBandwidthDiagnosticSnapshot();
    expect(ranked.map((row) => row.path)).toContain("/api/missing/:id/:id");
    expect(ranked.find((row) => row.path === "/api/items/:id")).toMatchObject({ status304: 1, cacheRevalidations: 1 });
    expect(violations).toEqual([]);
  });
});

describe("request budgets, durations and error replies", () => {
  it("sorts request times into their buckets", () => {
    resetRequestMetricsForTests();
    for (const ms of [50, 100, 500, 1000, 5000]) recordDuration(ms);
    expect(metrics.durationBuckets).toEqual({ under100: 1, under500: 1, under1000: 1, under5000: 1, over5000: 1 });
    expect(metrics.durationMaxMs).toBe(5000);
    resetRequestMetricsForTests();
  });

  it("limits a privileged body by its raw bytes and by the length of any list in it", async () => {
    const app = express();
    app.use((req, _res, next) => {
      const raw = req.get("x-test-raw");
      if (raw === "text") Object.assign(req, { rawBody: "x".repeat(2 * 1024 * 1024) });
      if (raw === "buffer") Object.assign(req, { rawBody: Buffer.alloc(2 * 1024 * 1024) });
      next();
    });
    app.use(express.json());
    app.post("/repair", privilegedRequestBudget(), (_req, res) => {
      res.json({ ok: true });
    });
    const post = (body: object, raw = "") => request(app).post("/repair").set("x-test-raw", raw).send(body);
    expect((await post({}, "text")).body).toMatchObject({
      code: "PRIVILEGED_BODY_TOO_LARGE",
      maxBodyBytes: 1024 * 1024,
    });
    expect((await post({}, "buffer")).status).toBe(413);
    const list = (length: number) => Array.from({ length }, (_, i) => i);
    expect((await post(list(2001))).body).toMatchObject({ field: "body", maxCollectionItems: 2000 });
    expect((await post(list(2000))).body).toEqual({ ok: true });
    expect((await request(app).post("/repair")).body).toEqual({ ok: true });
  });

  it("answers an error with its own status and hides a server fault in production", async () => {
    const app = express();
    app.get("/status/:code", (req, _res, next) => {
      next(Object.assign(new Error(`boom ${req.params.code}`), { statusCode: Number(req.params.code) || undefined }));
    });
    app.get("/blank", (_req, _res, next) => {
      next(Object.assign(new Error(""), { status: 418 }));
    });
    registerErrorHandler(app);
    expect((await request(app).get("/status/422")).body.message).toBe("boom 422");
    expect((await request(app).get("/status/none")).status).toBe(500);
    const blank = await request(app).get("/blank");
    expect([blank.status, blank.body.message]).toEqual([418, "Internal Server Error"]);
  });
});

describe("barcode pictures", () => {
  it("renders the same code once and refuses codes a scanner could not read", async () => {
    const svg = await renderBarcodeSvg(" RB-100 ");
    expect(svg).toMatch(/^<svg/);
    expect(await renderBarcodeSvg("RB-100")).toBe(svg);
    await expect(renderBarcodeSvg("  ")).rejects.toThrow("Invalid barcode length");
    await expect(renderBarcodeSvg("x".repeat(129))).rejects.toThrow("Invalid barcode length");
  });
});

describe("the read cache", () => {
  function cachedApp(options: ConstructorParameters<typeof ReadMicrocacheStore>[0]) {
    const store = new ReadMicrocacheStore(options);
    const gate = new EventEmitter();
    const seen: string[] = [];
    const app = express();
    app.use((req, _res, next) => {
      Object.assign(req, { session: { userId: "u1", currentCompanyId: 1 } });
      next();
    });
    app.use(store.middleware);
    app.get("/api/reports/containers", (req, res) => {
      seen.push(String(req.query.n));
      if (req.query.hold && seen.length !== 3) gate.once("go", () => res.json({ n: req.query.n }));
      else if (req.query.nothing) res.json(undefined);
      else res.json({ n: req.query.n, pad: "x".repeat(Number(req.query.pad ?? 0)) });
      gate.emit("seen");
    });
    const get = (query: string) => request(app).get(`/api/reports/containers?${query}`);
    return { store, gate, seen, get };
  }

  it("drops the oldest reply once the cache is full and never keeps an oversized one", async () => {
    let now = 1_000;
    const { store, seen, get } = cachedApp({ maxEntries: 2, maxBodyBytes: 200, ttlMs: 100, now: () => now });
    for (const query of ["n=1", "n=2", "n=3", "n=1"]) expect((await get(query)).status).toBe(200);
    expect(seen).toEqual(["1", "2", "3", "1"]);
    expect(store.stats()).toMatchObject({ entries: 2, evictions: 2, hits: 0, misses: 4 });
    expect((await get("n=1")).headers["x-erp-read-cache"]).toBe("HIT");
    await get("n=9&pad=500");
    await get("n=8&nothing=1");
    expect(store.stats()).toMatchObject({ entries: 2, stores: 4 });
    now += 200;
    expect(store.stats()).toMatchObject({ entries: 0, bytes: 0 });
    expect((await get("n=1")).headers["x-erp-read-cache"]).toBe("MISS");
  });

  it("answers an identical read from the one in flight, unless a write came between", async () => {
    const { store, gate, seen, get } = cachedApp({});
    const pair = async (between: () => void) => {
      const started = new Promise((resolve) => gate.once("seen", resolve));
      const first = get("n=5&hold=1").then((res) => res);
      await started;
      const second = get("n=5&hold=1").then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 60));
      between();
      await new Promise((resolve) => setTimeout(resolve, 60));
      gate.emit("go");
      return Promise.all([first, second]);
    };
    const [, shared] = await pair(() => undefined);
    expect(shared.headers["x-erp-read-cache"]).toBe("COALESCED");
    expect(seen).toHaveLength(1);
    store.clearForWrite();
    const [, own] = await pair(() => store.clearForWrite());
    expect(own.body.n).toBe("5");
    expect(seen).toHaveLength(3);
    expect(store.stats()).toMatchObject({ coalesced: 1, entries: 0 });
  });
});
