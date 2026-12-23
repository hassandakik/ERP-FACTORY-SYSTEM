import { isRecord } from "./typeGuards";
import { findRealtimeWriteRule } from "./realtimeWriteTopicRules";

export const REALTIME_INVALIDATION_TOPICS = [
  "inventory",
  "pos",
  "accounting",
  "fx",
  "factory",
  "scans",
  "payroll",
  "containers",
  "reference",
  "communications",
  "presence",
  "retail",
  "properties",
  "admin",
  "documents",
] as const;

export type RealtimeInvalidationTopic = (typeof REALTIME_INVALIDATION_TOPICS)[number];

export interface RealtimeInvalidationMessage {
  type: "invalidate";
  /** Missing topics means safe legacy blanket invalidation. */
  topics?: RealtimeInvalidationTopic[];
  /** Optional location scope. Queries with an explicit different location can stay warm. */
  locationIds?: number[];
}

export interface RealtimeWriteInvalidation {
  topics?: RealtimeInvalidationTopic[];
  locationIds?: number[];
}

const TOPIC_SET = new Set<string>(REALTIME_INVALIDATION_TOPICS);

function positiveInteger(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function uniquePositiveIntegers(values: unknown[]): number[] | undefined {
  const ids = new Set<number>();
  for (const value of values) {
    const id = positiveInteger(value);
    if (id !== null) ids.add(id);
  }
  return ids.size > 0 ? [...ids] : undefined;
}

function uniqueTopics(values: unknown[]): RealtimeInvalidationTopic[] | undefined {
  const topics = new Set<RealtimeInvalidationTopic>();
  for (const value of values) {
    if (typeof value === "string" && TOPIC_SET.has(value)) topics.add(value as RealtimeInvalidationTopic);
  }
  return topics.size > 0 ? [...topics] : undefined;
}

export function parseRealtimeInvalidationMessage(value: unknown): RealtimeInvalidationMessage | null {
  if (!isRecord(value) || value.type !== "invalidate") return null;

  const topics = Array.isArray(value.topics) ? uniqueTopics(value.topics) : undefined;
  const locationIds = Array.isArray(value.locationIds) ? uniquePositiveIntegers(value.locationIds) : undefined;

  return {
    type: "invalidate",
    ...(topics ? { topics } : {}),
    ...(locationIds ? { locationIds } : {}),
  };
}

function requestPath(value: string): string {
  const queryIndex = value.indexOf("?");
  return queryIndex >= 0 ? value.slice(0, queryIndex) : value;
}

function startsWithAny(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => path.startsWith(prefix));
}

function locationIdsFromWrite(path: string, body: unknown): number[] | undefined {
  const candidates: unknown[] = [];
  const locationMatch = path.match(/^\/api\/locations\/(\d+)(?:\/|$)/);
  if (locationMatch) candidates.push(locationMatch[1]);

  if (isRecord(body)) {
    candidates.push(
      body.locationId,
      body.location_id,
      body.fromLocationId,
      body.toLocationId,
      body.sourceLocationId,
      body.destinationLocationId
    );
  }

  return uniquePositiveIntegers(candidates);
}

/**
 * Machine-cadence telemetry: tab/session heartbeats and screen-feed frame +
 * pointer ingest. These change no query-backed data (consumers read via SSE or
 * their own polling), so they must not emit write invalidations — otherwise
 * every 4s heartbeat broadcasts a topic-less (blanket) invalidate that forces
 * every connected client to refetch all of its active queries.
 */
export function isRealtimeTelemetryWrite(method: string, url: string): boolean {
  if (method !== "POST") return false;
  const path = requestPath(url);
  return (
    path === "/api/screen-feed" ||
    path === "/api/screen-feed/pointer" ||
    path === "/api/screen-feed/control/tab-heartbeat" ||
    /^\/api\/screen-feed\/control\/sessions\/[^/]+\/heartbeat$/.test(path)
  );
}

/**
 * Data-free realtime nudge: "check /api/build-info now". Sent to every socket
 * when an administrator issues a global force refresh, so tabs react without
 * waiting for their slow fallback poll. Older clients ignore unknown types.
 */
export const BUILD_INFO_CHECK_MESSAGE_TYPE = "build-info:check";

const WRITE_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function usesDedicatedRealtimeEvents(url: string): boolean {
  const path = requestPath(url);
  return (
    path === "/api/chat" ||
    path.startsWith("/api/chat/") ||
    path === "/api/user-presence" ||
    path.startsWith("/api/user-presence/")
  );
}

/**
 * Writes that change only the caller's own browser session. Their invalidation
 * goes to that user's sockets only: a company switch used to send a
 * refetch-everything message to every colleague in the old (or new) company.
 */
const SESSION_SCOPED_WRITE_PATHS = new Set(["/api/auth/set-company"]);

export function isSessionScopedWrite(url: string): boolean {
  return SESSION_SCOPED_WRITE_PATHS.has(requestPath(url));
}

function isSilentWrite(url: string): boolean {
  const rule = findRealtimeWriteRule(requestPath(url));
  return rule !== undefined && "silent" in rule;
}

/**
 * Whether a successful API write should emit a realtime invalidation.
 * Chat/presence have dedicated realtime events, machine-cadence telemetry
 * changes no query-backed data, and the rule table's `silent` writes
 * (credentials, previews) change nothing another session shows.
 */
export function shouldEmitWriteInvalidation(method: string, url: string): boolean {
  return (
    WRITE_METHODS.has(method) &&
    !usesDedicatedRealtimeEvents(url) &&
    !isRealtimeTelemetryWrite(method, url) &&
    !isSilentWrite(url)
  );
}

/**
 * Classify a successful API write into the smallest safe realtime topic set.
 * Unknown paths and the rule table's `blanket` entries intentionally return no
 * topics, which keeps the legacy blanket invalidation fallback instead of
 * risking stale data.
 */
export function classifyRealtimeWrite(url: string, body: unknown): RealtimeWriteInvalidation {
  const path = requestPath(url);
  const locationIds = locationIdsFromWrite(path, body);
  const topics = erpWriteTopics(path) ?? factoryWriteTopics(path) ?? sharedWriteTopics(path);
  return {
    ...(topics ? { topics } : {}),
    ...(locationIds ? { locationIds } : {}),
  };
}

function matchesPath(path: string) {
  return path === "/api/user-presence" || path.startsWith("/api/user-presence/");
}
function erpWriteTopics(path: string): RealtimeInvalidationTopic[] | undefined {
  if (path === "/api/exchange-rates") {
    // FX changes reprice only current management USD views, not old vouchers.
    // Separate topic lets other tabs refresh even intentionally stable reports.
    return ["fx"];
  }
  if (startsWithAny(path, ["/api/pos", "/api/sales"])) {
    return ["pos", "inventory", "accounting"];
  }
  if (startsWithAny(path, ["/api/stock-transfers", "/api/stock-transfer"])) {
    return ["inventory", "accounting"];
  }
  if (
    startsWithAny(path, [
      "/api/suppliers",
      "/api/customers",
      "/api/employees",
      "/api/stock-groups",
      "/api/stock-categories",
      "/api/stock-grades",
      "/api/stock-items",
      "/api/ledger-accounts",
      "/api/bank-accounts",
      "/api/fixed-assets",
      "/api/company-settings",
      "/api/user-preferences",
    ])
  ) {
    return ["reference"];
  }
  if (/^\/api\/locations(?:\/\d+)?\/?$/.test(path)) {
    // Location create, rename and archive change the cached reference list as
    // well as inventory views. Ordinary stock movements must stay inventory-only.
    return ["inventory", "reference"];
  }
  if (startsWithAny(path, ["/api/inventory", "/api/locations", "/api/stock", "/api/bales"])) {
    return ["inventory"];
  }
  if (startsWithAny(path, ["/api/vouchers", "/api/voucher-entries"])) {
    return ["accounting", "inventory"];
  }
  if (
    startsWithAny(path, [
      "/api/accounts",
      "/api/ledger",
      "/api/fiscal-transfers",
      "/api/global-transactions",
      "/api/credit-notes",
      "/api/golden-coast",
    ])
  ) {
    return ["accounting"];
  }
}
function factoryWriteTopics(path: string): RealtimeInvalidationTopic[] | undefined {
  if (/^\/api\/factory\/customer-proformas\/\d+\/transfer\/?$/.test(path)) {
    // Ownership changes affect customer-list balances as well as proforma cards.
    return ["factory", "reference"];
  }
  if (path.startsWith("/api/factory/daybook")) {
    return ["factory", "accounting"];
  }
  if (startsWithAny(path, ["/api/factory/payroll", "/api/factory-payroll"])) {
    return ["factory", "payroll", "accounting"];
  }
  if (startsWithAny(path, ["/api/factory/daily-bale-scans", "/api/factory/ground-scan-items"])) {
    return ["scans"];
  }
  if (path === "/api/factory/intelligence-suite/settings") {
    // The switches travel with the cached Factory settings that navigation reads.
    return ["factory", "reference"];
  }
  if (startsWithAny(path, ["/api/factory/bale-products", "/api/factory/categories"])) {
    // The three live production projections include current catalogue names and prices.
    return ["factory", "reference"];
  }
  if (startsWithAny(path, ["/api/factory/settings", "/api/factory/my-access", "/api/factory/users"])) {
    return ["reference"];
  }
  if (startsWithAny(path, ["/api/factory/customers", "/api/factory/suppliers"])) {
    return ["factory", "accounting", "reference"];
  }
  if (
    startsWithAny(path, [
      "/api/factory/workers",
      "/api/factory/employees",
      "/api/factory/worker-categories",
      "/api/factory/cash-accounts",
    ])
  ) {
    return ["payroll", "accounting", "reference"];
  }
  if (path.startsWith("/api/factory")) {
    return ["factory"];
  }
}
function sharedWriteTopics(path: string): RealtimeInvalidationTopic[] | undefined {
  if (startsWithAny(path, ["/api/containers", "/api/import", "/api/sp"])) {
    return ["containers", "inventory", "accounting"];
  }
  if (matchesPath(path)) {
    return ["presence"];
  }
  if (
    startsWithAny(path, [
      "/api/notifications",
      "/api/intercompany-notifications",
      "/api/business-alerts",
      "/api/chat",
      "/api/user-notes",
      "/api/presence",
    ])
  ) {
    return ["communications"];
  } else {
    // Families outside the chain above: see shared/realtimeWriteTopicRules.ts.
    const rule = findRealtimeWriteRule(path);
    if (rule && "topics" in rule) return [...rule.topics];
  }
}
