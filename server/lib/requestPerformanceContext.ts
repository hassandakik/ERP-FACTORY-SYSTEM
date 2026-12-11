import { AsyncLocalStorage } from "node:async_hooks";

type RequestPerformanceMetrics = {
  dbQueryCount: number;
  dbDurationMs: number;
};

type RequestPerformanceStore = RequestPerformanceMetrics & {
  /** "METHOD /normalised/path" of the request, named in slow-query logs. */
  route?: string;
};

const storage = new AsyncLocalStorage<RequestPerformanceStore>();

export function runWithRequestPerformanceContext<T>(callback: () => T): T {
  // A nested context (bandwidth debug) keeps the route the outer one named.
  return storage.run({ dbQueryCount: 0, dbDurationMs: 0, route: storage.getStore()?.route }, callback);
}

export function isRequestPerformanceContextActive(): boolean {
  return storage.getStore() !== undefined;
}

/** Name the request ("METHOD /normalised/path") for slow-query logs. */
export function setRequestRoute(route: string): void {
  const store = storage.getStore();
  if (store) store.route = route;
}

export function getRequestRoute(): string | undefined {
  return storage.getStore()?.route;
}

export function recordDatabaseQuery(durationMs: number): void {
  const metrics = storage.getStore();
  if (!metrics) return;

  metrics.dbQueryCount += 1;
  if (Number.isFinite(durationMs) && durationMs > 0) {
    metrics.dbDurationMs += durationMs;
  }
}

export function getRequestPerformanceMetrics(): RequestPerformanceMetrics {
  const metrics = storage.getStore();
  return metrics
    ? { dbQueryCount: metrics.dbQueryCount, dbDurationMs: metrics.dbDurationMs }
    : { dbQueryCount: 0, dbDurationMs: 0 };
}
