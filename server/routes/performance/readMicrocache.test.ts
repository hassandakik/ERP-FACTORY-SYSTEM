import { describe, expect, it, vi } from "vitest";
import { makeRequest, makeResponse, storeJson } from "../../../tests/helpers/readMicrocacheFakes";
import {
  buildReadMicrocacheKey,
  createReadMicrocacheMiddleware,
  getReadMicrocacheStats,
  READ_MICROCACHE_PATHS,
  READ_MICROCACHE_TTL_MS,
} from "./readMicrocache";

describe("Phase 7C read microcache", () => {
  it("covers the current production bandwidth hotspots", () => {
    const expectedPaths = [
      "/api/sales-report",
      "/api/location-summary",
      "/api/reports/stock-movement",
      "/api/factory/payrolls",
      "/api/factory/payrolls/preview",
      "/api/accounts/all",
      "/api/factory/raw-stock",
      "/api/factory/mix-batches",
      "/api/factory/bale-ledger",
      "/api/factory/containers",
      "/api/factory/bale-products",
      "/api/factory/categories",
      "/api/factory/workers",
      "/api/containers",
      "/api/containers/otw-items",
      "/api/ledger-accounts",
      "/api/stock-items/light",
      "/api/locations",
      "/api/suppliers",
    ];

    for (const path of expectedPaths) expect(READ_MICROCACHE_PATHS.has(path)).toBe(true);
    expect(READ_MICROCACHE_PATHS.has("/api/pos/drafts")).toBe(false);
    expect(READ_MICROCACHE_TTL_MS.get("/api/sales-report")).toBe(120_000);
    expect(READ_MICROCACHE_TTL_MS.get("/api/factory/payrolls")).toBe(120_000);
    expect(READ_MICROCACHE_TTL_MS.get("/api/factory/bale-products")).toBe(300_000);
    expect(READ_MICROCACHE_TTL_MS.get("/api/factory/categories")).toBe(300_000);
    expect(READ_MICROCACHE_TTL_MS.get("/api/containers/otw-items")).toBe(30_000);
  });

  it("keeps stable reference endpoints on the five-minute ETag cache", () => {
    for (const endpoint of [
      "/api/company-settings",
      "/api/user/preferences",
      "/api/customers",
      "/api/bank-accounts",
      "/api/fixed-assets",
      "/api/stock-categories",
      "/api/stock-grades",
      "/api/factory/my-access",
      "/api/factory/worker-categories",
    ]) {
      expect(READ_MICROCACHE_TTL_MS.get(endpoint), endpoint).toBe(300_000);
    }
  });

  it("isolates cache keys by identity, query, client date, and Factory catalog language", () => {
    const base = buildReadMicrocacheKey(makeRequest());
    const differentQuery = buildReadMicrocacheKey(
      makeRequest({ originalUrl: "/api/accounts/all?startDate=2026-07-02" })
    );
    const differentDate = buildReadMicrocacheKey(makeRequest({ headers: { "x-client-date": "2026-07-31" } }));
    const factoryBase = buildReadMicrocacheKey(
      makeRequest({
        path: "/api/factory/categories",
        originalUrl: "/api/factory/categories",
        session: { userId: 7, currentCompanyId: 3, factoryCompanyId: 3, currentRole: "Admin" },
      })
    );
    const differentLanguageHeader = buildReadMicrocacheKey(
      makeRequest({
        path: "/api/factory/categories",
        originalUrl: "/api/factory/categories",
        headers: { "x-factory-catalog-language": "fr" },
        session: { userId: 7, currentCompanyId: 3, factoryCompanyId: 3, currentRole: "Admin" },
      })
    );
    const differentLanguageCookie = buildReadMicrocacheKey(
      makeRequest({
        path: "/api/factory/categories",
        originalUrl: "/api/factory/categories",
        headers: { cookie: "factory_catalog_language=ar" },
        session: { userId: 7, currentCompanyId: 3, factoryCompanyId: 3, currentRole: "Admin" },
      })
    );
    const differentUser = buildReadMicrocacheKey(makeRequest({ session: { userId: 8, currentCompanyId: 3 } }));
    const differentCompany = buildReadMicrocacheKey(makeRequest({ session: { userId: 7, currentCompanyId: 4 } }));

    expect(differentQuery).not.toBe(base);
    expect(differentDate).not.toBe(base);
    expect(differentLanguageHeader).not.toBe(factoryBase);
    expect(differentLanguageCookie).not.toBe(factoryBase);
    expect(differentLanguageHeader).not.toBe(differentLanguageCookie);
    expect(buildReadMicrocacheKey(makeRequest({ headers: { "x-factory-catalog-language": "fr" } }))).toBe(base);
    expect(differentUser).not.toBe(base);
    expect(differentCompany).not.toBe(base);
  });

  it("serves a successful repeated JSON read from the short cache", () => {
    let currentTime = 1_000;
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 1_000, now: () => currentTime });
    const request = makeRequest();
    const firstResponse = makeResponse();
    storeJson(middleware, request, firstResponse, { total: 12 });

    expect(firstResponse.jsonBody).toEqual({ total: 12 });
    expect(firstResponse.headers["Cache-Control"]).toBe("private, no-cache, must-revalidate");
    expect(firstResponse.headers.Vary).toContain("X-Factory-Catalog-Language");
    expect(firstResponse.headers.ETag).toBeTruthy();

    currentTime = 1_500;
    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.sentBody).toBe(JSON.stringify({ total: 12 }));
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
    expect(getReadMicrocacheStats().hits).toBe(1);
  });

  it("preserves pagination metadata headers on cache hits", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest();
    const firstResponse = makeResponse();
    firstResponse.setHeader("X-Total-Count", "42");
    firstResponse.setHeader("X-Page", "2");
    firstResponse.setHeader("X-Page-Size", "10");
    firstResponse.setHeader("X-Total-Pages", "5");
    firstResponse.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
    storeJson(middleware, request, firstResponse, { items: [] });

    const secondResponse = makeResponse();
    middleware(request, secondResponse, vi.fn());

    expect(secondResponse.headers["X-Total-Count"]).toBe("42");
    expect(secondResponse.headers["X-Page"]).toBe("2");
    expect(secondResponse.headers["X-Page-Size"]).toBe("10");
    expect(secondResponse.headers["X-Total-Pages"]).toBe("5");
    expect(secondResponse.headers["Access-Control-Expose-Headers"]).toContain("X-Total-Count");
  });

  it("does not treat service-worker no-store semantics as an ERP-cache bypass", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest({ headers: { "cache-control": "no-store" } });
    storeJson(middleware, request, makeResponse(), { total: 12 });

    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("returns 304 when the browser revalidates an unchanged cached response", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const firstResponse = makeResponse();
    storeJson(middleware, makeRequest(), firstResponse, { total: 12 });

    const secondResponse = makeResponse();
    const request = makeRequest({ headers: { "if-none-match": firstResponse.headers.ETag } });
    middleware(request, secondResponse, vi.fn());

    expect(secondResponse.statusCode).toBe(304);
    expect(secondResponse.ended).toBe(true);
    expect(secondResponse.sentBody).toBeUndefined();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("REVALIDATED");
  });

  it("caches payroll preview POSTs by stable request body", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const firstRequest = makeRequest({
      method: "POST",
      path: "/api/factory/payrolls/preview",
      originalUrl: "/api/factory/payrolls/preview",
      body: { periodEnd: "2026-07-31", periodStart: "2026-07-01" },
    });
    storeJson(middleware, firstRequest, makeResponse(), { workers: 12 });

    const secondRequest = makeRequest({
      method: "POST",
      path: "/api/factory/payrolls/preview",
      originalUrl: "/api/factory/payrolls/preview",
      body: { periodStart: "2026-07-01", periodEnd: "2026-07-31" },
    });
    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(secondRequest, secondResponse, secondNext);

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
    expect(secondResponse.sentBody).toBe(JSON.stringify({ workers: 12 }));
  });

  it("supports dynamic heavy read paths", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest({
      path: "/api/locations/12/inventory",
      originalUrl: "/api/locations/12/inventory?profile=combined",
    });
    storeJson(middleware, request, makeResponse(), { rows: 10 });

    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("caches compact location inventory on the same scoped path family", () => {
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5_000 });
    const request = makeRequest({
      path: "/api/locations/12/inventory/light",
      originalUrl: "/api/locations/12/inventory/light",
    });
    storeJson(middleware, request, makeResponse(), [{ stockItemId: 4, quantity: "12" }]);

    const secondResponse = makeResponse();
    const secondNext = vi.fn();
    middleware(request, secondResponse, secondNext);

    expect(secondNext).not.toHaveBeenCalled();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("HIT");
  });

  it("does not cache failed responses or requests outside the allowlist", () => {
    const middleware = createReadMicrocacheMiddleware();
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(500), { message: "failed" });

    const retryNext = vi.fn();
    middleware(request, makeResponse(), retryNext);
    expect(retryNext).toHaveBeenCalledOnce();

    const unrelatedRequest = makeRequest({ path: "/api/vouchers", originalUrl: "/api/vouchers" });
    const unrelatedNext = vi.fn();
    middleware(unrelatedRequest, makeResponse(), unrelatedNext);
    expect(unrelatedNext).toHaveBeenCalledOnce();
  });

  it("expires entries after the configured TTL", () => {
    let currentTime = 10;
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 5, now: () => currentTime });
    const request = makeRequest();
    storeJson(middleware, request, makeResponse(), { ok: true });

    currentTime = 16;
    const next = vi.fn();
    middleware(request, makeResponse(), next);
    expect(next).toHaveBeenCalledOnce();
  });
});

it("does not reuse or populate the read microcache for a strict custom type even with an existing unrestricted entry", () => {
  const middleware = createReadMicrocacheMiddleware({ ttlMs: 5000 });
  const request = makeRequest({ path: "/api/stock-items", originalUrl: "/api/stock-items?page=1" });
  storeJson(middleware, request, makeResponse(), { openingRate: "987654.32" });
  const protectedRequest = makeRequest({
    path: request.path,
    originalUrl: request.originalUrl,
    customStrictRead: true,
  });
  const response = makeResponse();
  const next = vi.fn();
  middleware(protectedRequest, response, next);
  expect(next).toHaveBeenCalledOnce();
  expect(response.sentBody).toBeUndefined();
  response.json({ name: "No cost" });
  expect(response.headers["X-ERP-Read-Cache"]).toBeUndefined();
});
