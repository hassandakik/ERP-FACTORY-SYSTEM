/**
 * Audit item 4.8: an explicit cache clear reaches every instance.
 *
 * A company exchange-rate save clears that company's financial summaries
 * (net profit, ratios, expense breakdown, group snapshots, import-cycle
 * balance). The clear used to reach only the instance that saved. Here
 * "instance A" (the one that saved) and "instance B" (holding cached figures)
 * each LISTEN on their own pool against the same database.
 */
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { _icCache } from "../server/routes/import-cycle/_helpers";
import {
  type ClusterCacheInvalidationBus,
  startClusterCacheInvalidation,
} from "../server/lib/clusterCacheInvalidation";
import {
  invalidateCompanyFxRateCaches,
  invalidateCompanyFxRateCachesEverywhere,
  startCompanyFxRateCacheRelay,
} from "../server/services/accounting/invalidateCompanyFxRateCaches";
import { _getCached, _setCached } from "../server/services/shared/ttlCache";

const poolA = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const poolB = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const COMPANY = 940_001;
const OTHER = 940_002;

let busB: ClusterCacheInvalidationBus;
let busA: ClusterCacheInvalidationBus;
const receivedByA: number[] = [];

describe("cache invalidation across instances (audit 4.8)", () => {
  beforeAll(async () => {
    // Instance B clears its real caches when another instance says so.
    busB = startClusterCacheInvalidation({
      pool: poolB,
      instanceId: "instance-B",
      handlers: { "company-fx-rate": (companyId) => void invalidateCompanyFxRateCaches(companyId) },
    });
    // Instance A: the application's own relay (the one invalidateCompanyFxRateCachesEverywhere publishes on).
    busA = startCompanyFxRateCacheRelay(poolA, "instance-A");
    await vi.waitFor(() => expect(busA.isReady() && busB.isReady()).toBe(true));
  });
  afterAll(async () => {
    await busA.stop();
    await busB.stop();
    await poolA.end();
    await poolB.end();
  });

  it("clears another instance's cached financial figures for that company only", async () => {
    const observer = startClusterCacheInvalidation({
      pool: poolB,
      instanceId: "observer",
      handlers: { "company-fx-rate": (companyId) => void receivedByA.push(companyId) },
    });
    await expect.poll(() => observer.isReady()).toBe(true);

    _setCached(`net-profit:${COMPANY}:2026-12-09`, { netProfit: 1 });
    _setCached(`group-net-position:2026-12-09:live:${OTHER},${COMPANY}`, { total: 2 });
    _setCached(`net-profit:${OTHER}:2026-12-09`, { netProfit: 3 });
    _icCache.set(`import-cycle-balance:${COMPANY}`, { data: {}, expiresAt: Date.now() + 30_000 });

    // Instance A saved a rate for COMPANY: it publishes the clear.
    await busA.publish({ kind: "company-fx-rate", companyId: COMPANY });

    await expect.poll(() => _getCached(`net-profit:${COMPANY}:2026-12-09`)).toBeNull();
    expect(_getCached(`group-net-position:2026-12-09:live:${OTHER},${COMPANY}`)).toBeNull();
    expect(_icCache.has(`import-cycle-balance:${COMPANY}`)).toBe(false);
    // Another company's figures are untouched.
    expect(_getCached(`net-profit:${OTHER}:2026-12-09`)).toEqual({ netProfit: 3 });
    await expect.poll(() => receivedByA).toEqual([COMPANY]);
    await observer.stop();
  });

  it("publishes from the save path and ignores the instance's own messages", async () => {
    const seen: number[] = [];
    const own = startClusterCacheInvalidation({
      pool: poolA,
      instanceId: "instance-A",
      handlers: { "company-fx-rate": (companyId) => void seen.push(companyId) },
    });
    const other = startClusterCacheInvalidation({
      pool: poolB,
      instanceId: "instance-C",
      handlers: { "company-fx-rate": (companyId) => void seen.push(-companyId) },
    });
    await expect.poll(() => own.isReady() && other.isReady()).toBe(true);

    invalidateCompanyFxRateCachesEverywhere(OTHER);
    await expect.poll(() => seen).toEqual([-OTHER]);
    await own.stop();
    await other.stop();
  });
});
