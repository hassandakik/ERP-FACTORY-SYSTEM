/**
 * Rate revisions do not touch historical voucher amounts. They DO change
 * presentational USD translations, so they must clear financial read caches
 * after (and only after) the audited company rate transaction commits.
 *
 * invalidateCompanyFxRateCaches clears the current Node process;
 * invalidateCompanyFxRateCachesEverywhere also publishes the clear to every
 * other instance over LISTEN/NOTIFY (audit 4.8, lib/clusterCacheInvalidation).
 * Current group snapshots also bypass their five-minute cache.
 */
import {
  type ClusterCacheInvalidationBus,
  type ClusterCacheInvalidationOptions,
  startClusterCacheInvalidation,
} from "../../lib/clusterCacheInvalidation";
import { _invalidateCachedWhere } from "../shared/ttlCache";
import { _icCache } from "../../routes/import-cycle/_helpers";

export function invalidateCompanyFxRateCaches(companyId: number): number {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) return 0;

  const financialPrefixes = [`net-profit:${companyId}:`, `ratios:${companyId}:`, `expense-breakdown:${companyId}:`];
  const invalidatedShared = _invalidateCachedWhere((key) => {
    if (financialPrefixes.some((prefix) => key.startsWith(prefix))) return true;
    if (!key.startsWith("group-net-position:")) return false;
    const parts = key.split(":");
    // group-net-position:asOfDate:live|historical:authorized-company-id-list
    if (parts.length !== 4) return false;
    return parts[3].split(",").some((id) => id === String(companyId));
  });
  const icKey = `import-cycle-balance:${companyId}`;
  const invalidatedImportCycle = _icCache.delete(icKey) ? 1 : 0;
  return invalidatedShared + invalidatedImportCycle;
}

let relay: ClusterCacheInvalidationBus | null = null;

/**
 * Starts listening for the rate-cache clears other instances publish
 * (audit 4.8); server/index.ts calls it once at startup.
 */
export function startCompanyFxRateCacheRelay(
  pool: ClusterCacheInvalidationOptions["pool"],
  instanceId?: string
): ClusterCacheInvalidationBus {
  relay ??= startClusterCacheInvalidation({
    pool,
    instanceId,
    handlers: { "company-fx-rate": (companyId) => void invalidateCompanyFxRateCaches(companyId) },
  });
  return relay;
}

/**
 * Releases the relay's dedicated LISTEN client. Shutdown must call this before
 * pool.end(): pg's Pool.end() waits for every checked-out client, and the relay
 * holds one for as long as it listens, so without it shutdown never completes.
 */
export async function stopCompanyFxRateCacheRelay(): Promise<void> {
  const active = relay;
  relay = null;
  await active?.stop();
}

/** Clears this instance's caches and asks every other instance to clear theirs. */
export function invalidateCompanyFxRateCachesEverywhere(companyId: number): number {
  const removed = invalidateCompanyFxRateCaches(companyId);
  if (relay && Number.isSafeInteger(companyId) && companyId > 0) {
    void relay.publish({ kind: "company-fx-rate", companyId });
  }
  return removed;
}
