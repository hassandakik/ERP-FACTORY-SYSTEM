import type { RequestHandler } from "express";
import {
  startReadMicrocacheCoordinator,
  type ReadMicrocacheInvalidation,
} from "../../services/performance/readMicrocacheCoordinator";
import {
  EMPTY_STATS,
  type ReadMicrocacheController,
  type ReadMicrocacheOptions,
  type ReadMicrocacheStats,
} from "./readMicrocacheReadLocationIds";
import { createReadMicrocacheAuthGate } from "./readMicrocacheGates";
import { ReadMicrocacheStore } from "./readMicrocacheStore";
export { READ_MICROCACHE_PATHS, READ_MICROCACHE_TTL_MS } from "./readMicrocacheReadLocationIds";
export type { ReadMicrocacheStats } from "./readMicrocacheReadLocationIds";
export { buildReadMicrocacheKey } from "./buildReadMicrocacheKey";

let activeStatsReader: () => ReadMicrocacheStats = () => ({ ...EMPTY_STATS });

let publishCommittedInvalidation: (invalidation: ReadMicrocacheInvalidation) => void = () => undefined;
let stopActiveCoordinator: () => Promise<void> = async () => undefined;

/** Releases the invalidation listener's pool connection (graceful shutdown). */
export async function stopReadMicrocacheCoordinator(): Promise<void> {
  const stop = stopActiveCoordinator;
  stopActiveCoordinator = async () => undefined;
  await stop();
}

/** Successful writes registered before the HTTP cache middleware can notify it explicitly. */
export function invalidateCommittedReadCaches(invalidation: ReadMicrocacheInvalidation): void {
  publishCommittedInvalidation(invalidation);
}

export function getReadMicrocacheStats(): ReadMicrocacheStats {
  return activeStatsReader();
}

function createReadMicrocacheController(options: ReadMicrocacheOptions = {}): ReadMicrocacheController {
  const store = new ReadMicrocacheStore(options);
  activeStatsReader = () => store.stats();

  return {
    middleware: store.middleware,
    invalidate: (invalidation) => {
      if (invalidation) store.invalidateCache(invalidation);
      else store.clearForWrite();
    },
  };
}

export function createReadMicrocacheMiddleware(options: ReadMicrocacheOptions = {}): RequestHandler {
  return createReadMicrocacheController(options).middleware;
}

export function registerPerformanceReadMicrocache(app: { use: (handler: RequestHandler) => unknown }): void {
  // Integration suites write fixtures directly through Drizzle/pg, bypassing the
  // HTTP write boundary that invalidates this production cache. Keep those suites
  // deterministic while dedicated readMicrocache unit tests exercise the cache itself.
  if (process.env.NODE_ENV === "test") return;

  let invalidateLocalCache: (invalidation?: ReadMicrocacheInvalidation) => void = () => undefined;
  const coordinator = startReadMicrocacheCoordinator((invalidation) => invalidateLocalCache(invalidation));
  stopActiveCoordinator = coordinator.stop;
  const controller = createReadMicrocacheController({
    cacheEnabled: coordinator.isReady,
    publishInvalidation: coordinator.publishInvalidation,
  });
  invalidateLocalCache = controller.invalidate;
  publishCommittedInvalidation = (invalidation) => {
    controller.invalidate(invalidation);
    void coordinator.publishInvalidation(invalidation);
  };

  app.use(createReadMicrocacheAuthGate(controller));
}
