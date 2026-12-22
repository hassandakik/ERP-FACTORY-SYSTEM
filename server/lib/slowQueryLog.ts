import { createHash } from "node:crypto";
import { logger } from "./logger";
import { getRequestRoute, recordDatabaseStatement } from "./requestPerformanceContext";

const MAX_FINGERPRINT_LENGTH = 600;

/**
 * Normalise SQL into a fingerprint that names the statement without carrying
 * any value: comments go, string and numeric literals become `?`, IN/VALUES
 * lists of placeholders collapse to one, and whitespace is folded. Bound
 * parameters ($1, $2...) are never read, so their values cannot leak.
 */
export function fingerprintSql(sql: string): string {
  const normalised = sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, "?")
    .replace(/(?:\b[Ee])?'(?:[^']|'')*'/g, "?")
    .replace(/\$\d+/g, "?")
    .replace(/\b\d+(?:\.\d+)?\b/g, "?")
    .replace(/\s+/g, " ")
    .replace(/\(\s*\?(?:\s*,\s*\?)+\s*\)/g, "(?)")
    .replace(/\(\?\)(?:\s*,\s*\(\?\))+/g, "(?)")
    .trim();
  return normalised.length > MAX_FINGERPRINT_LENGTH ? `${normalised.slice(0, MAX_FINGERPRINT_LENGTH)}…` : normalised;
}

/** The SQL text of a pg `query` call: a string or a `{ text }` config. */
export function sqlTextOf(queryArgument: unknown): string | undefined {
  if (typeof queryArgument === "string") return queryArgument;
  if (queryArgument && typeof queryArgument === "object" && "text" in queryArgument) {
    const text = (queryArgument as { text?: unknown }).text;
    return typeof text === "string" ? text : undefined;
  }
  return undefined;
}

export function logSlowQuery(durationMillis: number, thresholdMillis: number, queryArgument: unknown): void {
  if (durationMillis < thresholdMillis) return;
  const sql = sqlTextOf(queryArgument);
  const fingerprint = sql ? fingerprintSql(sql) : undefined;
  logger.warn("Slow database query", {
    module: "database",
    action: "slow-query",
    durationMillis: Math.round(durationMillis),
    thresholdMillis,
    fingerprint,
    fingerprintHash: fingerprint ? createHash("sha1").update(fingerprint).digest("hex").slice(0, 12) : undefined,
    route: getRequestRoute(),
  });
}

/**
 * Time the promise-returning `query` calls of a leased client, so a slow
 * statement is named whether it ran through `pool.query` or inside a
 * transaction. Only the statement is timed, not the wait for a free
 * connection; callback and submittable (cursor/stream) forms pass through
 * untimed. A client is instrumented once: one whose `query` is already its
 * own property (timed before, or wrapped by other code such as test
 * transaction routing) is left alone. The timed method calls the class's own
 * `query`, never a wrapper read from the instance, so code that later wraps
 * `client.query` cannot loop back into it.
 */
export function timeClientQueries<T extends object>(client: T, thresholdMillis: () => number): T {
  if (Object.hasOwn(client, "query")) return client;
  const classQuery = (Object.getPrototypeOf(client) as { query?: unknown } | null)?.query;
  if (typeof classQuery !== "function") return client;
  const timed = function (this: unknown, ...args: unknown[]) {
    const startedAt = performance.now();
    const result = Reflect.apply(classQuery, this, args) as unknown;
    if (result && typeof (result as PromiseLike<unknown>).then === "function") {
      const observe = () => {
        const durationMillis = performance.now() - startedAt;
        recordDatabaseStatement(durationMillis);
        logSlowQuery(durationMillis, thresholdMillis(), args[0]);
      };
      (result as PromiseLike<unknown>).then(observe, observe);
    }
    return result;
  };
  (client as { query: unknown }).query = timed;
  return client;
}
