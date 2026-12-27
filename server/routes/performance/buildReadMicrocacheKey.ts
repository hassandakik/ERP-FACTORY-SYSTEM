// Extracted from ./readMicrocache.ts to keep that module under the source-size cap.
import { createHash } from "crypto";
import type { Request } from "express";
import { classifyRealtimeWrite, type RealtimeInvalidationTopic } from "../../../shared/realtimeInvalidation";
import type { ReadMicrocacheInvalidation } from "../../services/performance/readMicrocacheCoordinator";
import { isFxRateDependentPath } from "../../../shared/fxRateQueryInvalidation";
import {
  factoryCatalogLanguageKey,
  isReadOnlyPost,
  readLocationIds,
  requestCompanyIds,
  stableSerialize,
  type ReadMicrocacheEntry,
  type ReadMicrocacheScope,
} from "./readMicrocacheReadLocationIds";

const readTopics = new Map<string, readonly RealtimeInvalidationTopic[]>([
  ["/api/sales-report", ["pos", "accounting", "inventory", "reference"]],
  ["/api/dashboard/sales-report-all", ["pos", "accounting", "inventory", "reference"]],
  ["/api/pos/last-sold-prices", ["pos", "accounting"]],
  ["/api/location-summary", ["inventory"]],
  ["/api/stock-items", ["reference"]],
  ["/api/stock-items/light", ["reference"]],
  ["/api/stock-items/all-code-aliases", ["reference"]],
  ["/api/locations", ["reference"]],
  ["/api/reports/stock-movement", ["inventory", "accounting"]],
  ["/api/reports/opening-stock-summary", ["inventory", "accounting"]],
  ["/api/stock-transfers", ["inventory", "accounting"]],
  ["/api/reports/containers", ["containers", "inventory", "accounting"]],
  ["/api/containers", ["containers", "inventory", "accounting"]],
  ["/api/containers/active", ["containers", "inventory", "accounting"]],
  ["/api/containers/otw-items", ["containers", "inventory", "accounting"]],
  ["/api/accounts/all", ["accounting", "reference"]],
  ["/api/daybook", ["accounting"]],
  ["/api/accounts/voucher-sidebar", ["accounting"]],
  ["/api/stats/monthly-data", ["accounting"]],
  ["/api/ledger-accounts", ["reference"]],
  ["/api/ledger-accounts/parent-groups", ["reference"]],
  ["/api/factory/payrolls", ["factory", "payroll", "accounting"]],
  ["/api/factory/payrolls/preview", ["factory", "payroll", "accounting"]],
  ["/api/payroll/worker-payments-summary", ["factory", "payroll", "accounting"]],
  ["/api/factory/daily-bale-scans", ["scans"]],
  ["/api/factory/daily-bale-scans/produced", ["scans"]],
  ["/api/factory/raw-stock", ["factory", "inventory"]],
  ["/api/factory/raw-stock/available-containers", ["factory", "inventory"]],
  ["/api/factory/mix-batches", ["factory", "inventory"]],
  ["/api/factory/bale-ledger", ["factory", "inventory"]],
  ["/api/factory/production-value-report", ["factory", "inventory"]],
  ["/api/factory/bales/stock-entry-history", ["factory", "inventory"]],
  ["/api/factory/containers", ["factory", "containers"]],
  ["/api/factory/daybook", ["factory", "accounting"]],
  ["/api/factory/suppliers/with-balances", ["factory", "accounting"]],
  ["/api/factory/bale-products", ["reference"]],
  ["/api/factory/categories", ["reference"]],
  ["/api/factory/settings", ["reference"]],
  ["/api/factory/my-access", ["reference"]],
  ["/api/factory/suppliers", ["reference"]],
  ["/api/factory/worker-categories", ["reference"]],
  // Factory lists that carry live ledger balances (the customer list, and the account lists served
  // for the Factory-pinned company) must refresh after proforma, order or voucher changes.
  ["/api/factory/customers", ["factory", "accounting", "reference"]],
  ["/api/factory/accounts/list", ["factory", "accounting", "reference"]],
  ["/api/factory/agents/accounts", ["factory", "accounting", "reference"]],
  ["/api/factory/cash-accounts", ["reference", "accounting"]],
  ["/api/factory/workers", ["reference", "payroll", "accounting"]],
  ["/api/factory/employees", ["reference", "payroll", "accounting"]],
  ["/api/company-settings", ["reference"]],
  ["/api/user/preferences", ["reference"]],
  ["/api/customers", ["reference"]],
  ["/api/bank-accounts", ["reference"]],
  ["/api/fixed-assets", ["reference"]],
  ["/api/stock-categories", ["reference"]],
  ["/api/stock-grades", ["reference"]],
  ["/api/stock-groups", ["reference"]],
  ["/api/suppliers", ["reference"]],
  ["/api/worker-groups/with-members", ["reference"]],
  ["/api/employee-groups", ["reference"]],
  ["/api/user/companies", ["reference"]],
  ["/api/my-erp-pages", ["reference"]],
  ["/api/payroll/bonus-locations", ["reference"]],
]);

function readTopicsForPath(path: string): RealtimeInvalidationTopic[] | undefined {
  if (/^\/api\/locations\/\d+\/inventory(?:\/light)?\/?$/.test(path)) return ["inventory"];
  if (/^\/api\/accounts\/ledger\/\d+\/transactions\/?$/.test(path)) return ["accounting"];
  if (/^\/api\/vouchers\/\d+\/?$/.test(path)) return ["accounting"];
  if (/^\/api\/factory\/customer-(?:proformas|orders)\//.test(path)) return ["factory"];
  if (/^\/api\/factory\/workers\/attendance-report\/?$/.test(path)) return ["factory", "payroll"];

  const topics = readTopics.get(path);
  if (topics) return [...topics];
  if (path.startsWith("/api/factory/")) return ["factory"];
  return undefined;
}

export function buildReadScope(req: Request): ReadMicrocacheScope {
  const baseTopics = readTopicsForPath(req.path);
  // Some balances live in the long-lived reference microcache. A company FX
  // revision must evict their USD read models, while keeping unrelated stock
  // and supplier caches warm. Shared with the frontend FX query predicate.
  const topics: RealtimeInvalidationTopic[] | undefined = isFxRateDependentPath(req.path)
    ? [...new Set<RealtimeInvalidationTopic>([...(baseTopics ?? []), "fx"])]
    : baseTopics;
  const locationIds = readLocationIds(req);
  const companyIds = req.path === "/api/dashboard/sales-report-all" ? [] : requestCompanyIds(req);
  return {
    companyIds,
    ...(topics ? { topics } : {}),
    ...(locationIds ? { locationIds } : {}),
  };
}

export function buildWriteInvalidation(req: Request): ReadMicrocacheInvalidation {
  const classified = classifyRealtimeWrite(req.originalUrl || req.url, req.body);

  // Unknown write families deliberately keep the legacy blanket fallback. A
  // route we have not classified may mutate cross-company/global state, so
  // narrowing it only by the current session company could leave stale data.
  if (!classified.topics?.length) return {};

  const companyIds = requestCompanyIds(req);
  // A proforma transfer is published to browsers with the "reference" topic so
  // their customer lists refresh, but here the cached customer list is already
  // a "factory" entry: evicting every reference cache (stock items, groups...)
  // for it would only cost warm unrelated reads.
  const path = (req.originalUrl || req.url).split("?")[0];
  const topics = PROFORMA_TRANSFER_PATH.test(path)
    ? classified.topics.filter((topic) => topic !== "reference")
    : classified.topics;
  return {
    ...(companyIds.length > 0 ? { companyIds } : {}),
    ...classified,
    topics,
  };
}

const PROFORMA_TRANSFER_PATH = /^\/api\/factory\/customer-proformas\/\d+\/transfer\/?$/;

function idsIntersect(left: readonly number[], right: readonly number[]): boolean {
  const rightSet = new Set(right);
  return left.some((value) => rightSet.has(value));
}

function topicsIntersect(
  left: readonly RealtimeInvalidationTopic[],
  right: readonly RealtimeInvalidationTopic[]
): boolean {
  const rightSet = new Set<RealtimeInvalidationTopic>(right);
  return left.some((value) => rightSet.has(value));
}

export function entryMatchesInvalidation(
  entry: Pick<ReadMicrocacheEntry, "scope">,
  invalidation: ReadMicrocacheInvalidation
): boolean {
  if (invalidation.companyIds?.length) {
    if (entry.scope.companyIds.length === 0) return true;
    if (!idsIntersect(entry.scope.companyIds, invalidation.companyIds)) return false;
  }

  if (invalidation.topics?.length) {
    if (!entry.scope.topics?.length) return true;
    if (!topicsIntersect(entry.scope.topics, invalidation.topics)) return false;
  }

  if (invalidation.locationIds?.length && entry.scope.locationIds?.length) {
    if (!idsIntersect(entry.scope.locationIds, invalidation.locationIds)) return false;
  }

  return true;
}

export function buildReadMicrocacheKey(req: Request): string {
  const session = req.session;
  const bodyKey = isReadOnlyPost(req) ? stableSerialize(req.body ?? null) : "";
  return [
    req.method,
    req.originalUrl,
    req.headers["x-client-date"] ?? "none",
    factoryCatalogLanguageKey(req),
    bodyKey,
    session?.userId ?? "anonymous",
    session?.currentCompanyId ?? "none",
    session?.factoryCompanyId ?? "none",
    session?.currentRole ?? "none",
    session?.currentLocationId ?? "none",
    session?.currentPOSStation ?? "none",
  ].join("|");
}

export function makeEtag(body: string): string {
  const digest = createHash("sha1").update(body).digest("base64url").slice(0, 24);
  return `W/"${Buffer.byteLength(body, "utf8").toString(16)}-${digest}"`;
}

export function etagMatches(value: unknown, etag: string): boolean {
  if (typeof value !== "string") return false;
  return value
    .split(",")
    .map((candidate) => candidate.trim())
    .some((candidate) => candidate === "*" || candidate === etag);
}
