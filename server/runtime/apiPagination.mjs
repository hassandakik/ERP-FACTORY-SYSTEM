import process from "node:process";
import { applyResponseProfile } from "./apiPaginationProfiles.mjs";
import { runtimeConsole } from "./runtimeConsole.mjs";

const INSTALL_KEY = Symbol.for("erp.api-pagination-bridge.installed");
const PATCH_KEY = Symbol.for("erp.api-pagination-bridge.patch");

if (!globalThis[INSTALL_KEY]) {
  globalThis[INSTALL_KEY] = true;

  const DEFAULT_LIMIT = 100;
  const DEFAULT_MAX_LIMIT = 250;
  const maxLimit = readPositiveInt(process.env.API_PAGINATION_MAX_LIMIT, DEFAULT_MAX_LIMIT);
  const defaultLimit = Math.min(readPositiveInt(process.env.API_PAGINATION_DEFAULT_LIMIT, DEFAULT_LIMIT), maxLimit);

  const heavyArrayPaths = new Set([
    "/api/stock-items",
    "/api/inventory",
    "/api/factory/bales",
    "/api/factory/daybook",
    "/api/factory/v5/stock-allocation",
    "/api/vouchers",
    // /api/ledger-accounts intentionally excluded: voucher pickers need the full
    // list for all companies. Compact response profiles are available for picker
    // callers without changing the legacy array contract or applying pagination.
  ]);

  const heavyArrayPathPatterns = [
    /^\/api\/vouchers\/\d+\/(?:entries|view-entries)$/,
    /^\/api\/accounts\/(?:ledger|supplier|customer|employee|bank|asset)\/\d+\/transactions$/,
  ];

  function readPositiveInt(value, fallback) {
    const parsed = Number.parseInt(String(value ?? ""), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  function parseRequest(req) {
    try {
      const url = new URL(req?.originalUrl || req?.url || "/", "http://localhost");
      return { pathname: url.pathname, searchParams: url.searchParams };
    } catch {
      return { pathname: req?.path || req?.url || "/", searchParams: new URLSearchParams() };
    }
  }

  function isProtectedPath(pathname) {
    return heavyArrayPaths.has(pathname) || heavyArrayPathPatterns.some((pattern) => pattern.test(pathname));
  }

  function wantsPagination(searchParams) {
    return (
      searchParams.get("pagination") === "1" ||
      searchParams.has("page") ||
      searchParams.has("limit") ||
      searchParams.has("pageSize") ||
      searchParams.has("offset")
    );
  }

  function parsePagination(searchParams) {
    const requestedLimit = searchParams.get("limit") ?? searchParams.get("pageSize");
    const limit = Math.min(readPositiveInt(requestedLimit, defaultLimit), maxLimit);

    const offsetValue = searchParams.get("offset");
    if (offsetValue !== null) {
      const offset = Math.max(0, Number.parseInt(offsetValue, 10) || 0);
      return { page: Math.floor(offset / limit) + 1, limit, offset };
    }

    const page = readPositiveInt(searchParams.get("page"), 1);
    return { page, limit, offset: (page - 1) * limit };
  }

  function setPaginationHeaders(res, { total, page, limit, totalPages, defaultApplied, hasMore }) {
    if (res.headersSent) return;
    // Explicit truncation signal: the legacy array shape cannot carry a field.
    res.setHeader("X-Has-More", hasMore ? "true" : "false");
    res.setHeader("X-Total-Count", String(total));
    res.setHeader("X-Page", String(page));
    res.setHeader("X-Page-Size", String(limit));
    res.setHeader("X-Total-Pages", String(totalPages));
    res.setHeader("X-Default-Limit-Applied", defaultApplied ? "true" : "false");
    res.setHeader(
      "Access-Control-Expose-Headers",
      "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages, X-Default-Limit-Applied, X-Has-More"
    );
  }

  const expressNamespace = await import("express");
  const expressModule = expressNamespace.default || expressNamespace;
  const responsePrototype = expressModule.response || expressNamespace.response;

  if (responsePrototype?.json && !responsePrototype.json[PATCH_KEY]) {
    const originalJson = responsePrototype.json;

    const paginatedJson = function paginatedHeavyArrayJson(body) {
      const req = this.req;
      if (req?.method !== "GET") return originalJson.call(this, body);
      // The handler already paged in SQL (server/lib/sqlListPage.ts) and set
      // the headers itself: slicing again would drop or double-offset rows.
      if (this.locals?.sqlPaginated === true) return originalJson.call(this, body);

      const { pathname, searchParams } = parseRequest(req);
      const profiledBody = applyResponseProfile(pathname, searchParams, body);
      if (!Array.isArray(profiledBody) || !isProtectedPath(pathname)) {
        return originalJson.call(this, profiledBody);
      }

      const total = profiledBody.length;

      // Preserve the legacy array response shape while enforcing a safe default
      // upper bound for callers that have not opted into structured pagination.
      if (!wantsPagination(searchParams)) {
        const limit = defaultLimit;
        const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
        setPaginationHeaders(this, { total, page: 1, limit, totalPages, defaultApplied: true, hasMore: total > limit });
        return originalJson.call(this, profiledBody.slice(0, limit));
      }

      const { page, limit, offset } = parsePagination(searchParams);
      const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
      const items = profiledBody.slice(offset, offset + limit);

      const hasMore = offset + items.length < total;
      setPaginationHeaders(this, { total, page, limit, totalPages, defaultApplied: false, hasMore });
      return originalJson.call(this, {
        items,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
        hasMore,
      });
    };

    Object.defineProperty(paginatedJson, PATCH_KEY, { value: true });
    responsePrototype.json = paginatedJson;
  }

  runtimeConsole.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "INFO",
      message: "Heavy API pagination and payload profiles enabled",
      module: "api-pagination-bridge",
      defaultLimit,
      maxLimit,
      protectedPaths: [...heavyArrayPaths],
      protectedPathPatterns: heavyArrayPathPatterns.map((pattern) => pattern.source),
      responseProfiles: [
        "otw-summary",
        "stock-otw",
        "stock-otw-v2",
        "combined-detail",
        "worker-bales-summary",
        "picker",
        "view",
        "analytics",
      ],
    })
  );
}
