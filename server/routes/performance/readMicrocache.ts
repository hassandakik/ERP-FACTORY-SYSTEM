import type { RequestHandler } from "express";
import { checkPOSLocation, requireAuth } from "../../auth";
import { startReadMicrocacheCoordinator, type ReadMicrocacheInvalidation } from "./readMicrocacheCoordinator";
import {
  EMPTY_STATS,
  POS_LOCATION_READ_PATH,
  isCacheableRead,
  type ReadMicrocacheController,
  type ReadMicrocacheOptions,
  type ReadMicrocacheStats,
} from "./readMicrocacheReadLocationIds";
import { ReadMicrocacheStore } from "./readMicrocacheStore";
export { READ_MICROCACHE_PATHS, READ_MICROCACHE_TTL_MS } from "./readMicrocacheReadLocationIds";
export type { ReadMicrocacheStats } from "./readMicrocacheReadLocationIds";
export { buildReadMicrocacheKey } from "./buildReadMicrocacheKey";

let activeStatsReader: () => ReadMicrocacheStats = () => ({ ...EMPTY_STATS });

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
  const controller = createReadMicrocacheController({
    cacheEnabled: coordinator.isReady,
    publishInvalidation: coordinator.publishInvalidation,
  });
  invalidateLocalCache = controller.invalidate;

  app.use((req, res, next) => {
    if (!isCacheableRead(req)) return controller.middleware(req, res, next);

    void requireAuth(req, res, () => {
      const locationMatch = POS_LOCATION_READ_PATH.exec(req.path);
      if (!locationMatch) {
        controller.middleware(req, res, next);
        return;
      }

      const originalParams = req.params;
      req.params = { ...originalParams, locationId: locationMatch[1] };
      void checkPOSLocation(req, res, () => {
        req.params = originalParams;
        controller.middleware(req, res, next);
      });
    });
  });
}
