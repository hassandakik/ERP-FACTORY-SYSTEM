import { AsyncLocalStorage } from "node:async_hooks";

export type RequestPerformanceMetrics = {
  dbQueryCount: number;
  dbDurationMs: number;
};

/**
 * Where a request's database time went. `dbDurationMs` above stays the
 * historical sum of pool.query leases (wait + scope + statement); this
 * breakdown separates waiting for a connection from executing statements and
 * also counts statements run inside transactions (pool.connect), which the
 * historical counters never saw.
 */
export type RequestDatabaseBreakdown = {
  /** Time spent waiting for a free main-pool connection. */
  dbPoolWaitMs: number;
  /** Number of main-pool leases (pool.query and pool.connect). */
  dbLeaseCount: number;
  /** Statement execution time on leased clients, including transactions. */
  dbExecMs: number;
  /** Statements executed on leased clients, including transactions. */
  dbStatementCount: number;
  /** Tenant/audit scope round-trips (set_config) among those statements. */
  dbScopeQueryCount: number;
};

type RequestPerformanceStore = RequestPerformanceMetrics &
  RequestDatabaseBreakdown & {
    /** "METHOD /normalised/path" of the request, named in slow-query logs. */
    route?: string;
  };

const emptyBreakdown = (): RequestDatabaseBreakdown => ({
  dbPoolWaitMs: 0,
  dbLeaseCount: 0,
  dbExecMs: 0,
  dbStatementCount: 0,
  dbScopeQueryCount: 0,
});

const storage = new AsyncLocalStorage<RequestPerformanceStore>();

export function runWithRequestPerformanceContext<T>(callback: () => T): T {
  // A nested context (bandwidth debug) keeps the route the outer one named.
  return storage.run(
    { dbQueryCount: 0, dbDurationMs: 0, ...emptyBreakdown(), route: storage.getStore()?.route },
    callback
  );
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

export function recordDatabasePoolWait(waitMs: number): void {
  const metrics = storage.getStore();
  if (!metrics) return;
  metrics.dbLeaseCount += 1;
  if (Number.isFinite(waitMs) && waitMs > 0) metrics.dbPoolWaitMs += waitMs;
}

export function recordDatabaseStatement(durationMs: number): void {
  const metrics = storage.getStore();
  if (!metrics) return;
  metrics.dbStatementCount += 1;
  if (Number.isFinite(durationMs) && durationMs > 0) metrics.dbExecMs += durationMs;
}

export function recordDatabaseScopeQuery(): void {
  const metrics = storage.getStore();
  if (metrics) metrics.dbScopeQueryCount += 1;
}

export function getRequestDatabaseBreakdown(): RequestDatabaseBreakdown {
  return readBreakdown(storage.getStore());
}

/**
 * Returns a reader bound to the current request's store, for code (such as a
 * response writeHead hook) that may run outside the request's async context.
 */
export function bindRequestDatabaseBreakdown(): () => RequestDatabaseBreakdown & RequestPerformanceMetrics {
  const store = storage.getStore();
  return () => ({
    dbQueryCount: store?.dbQueryCount ?? 0,
    dbDurationMs: store?.dbDurationMs ?? 0,
    ...readBreakdown(store),
  });
}

function readBreakdown(store: RequestPerformanceStore | undefined): RequestDatabaseBreakdown {
  if (!store) return emptyBreakdown();
  return {
    dbPoolWaitMs: store.dbPoolWaitMs,
    dbLeaseCount: store.dbLeaseCount,
    dbExecMs: store.dbExecMs,
    dbStatementCount: store.dbStatementCount,
    dbScopeQueryCount: store.dbScopeQueryCount,
  };
}
