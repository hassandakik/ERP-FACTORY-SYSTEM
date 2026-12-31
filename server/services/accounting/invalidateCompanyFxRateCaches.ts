/**
 * Rate revisions do not touch historical voucher amounts. They DO change
 * presentational USD translations, so they must clear financial read caches
 * after (and only after) the audited company rate transaction commits.
 *
 * invalidateCompanyFxRateCaches clears the current Node process;
 * invalidateCompanyFxRateCachesEverywhere also publishes the clear to every
 * other instance over LISTEN/NOTIFY (audit 4.8, lib/clusterCacheInvalidation).
 * Current group snapshots also bypass their five-minute cache.
 *
 * The same relay carries the clear of a company's cached settings after a save.
 */
import {
  type ClusterCacheInvalidationBus,
  type ClusterCacheInvalidationOptions,
  startClusterCacheInvalidation,
} from "../../lib/clusterCacheInvalidation";
import { clearCompanySettingsCache } from "../../lib/companySettingsCache";
import { _invalidateCachedWhere } from "../shared/ttlCache";
import { refreshCompanyRules } from "../company-rules/loadCompanyRules";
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
 * Starts listening for the rate and settings cache clears other instances publish
 * (audit 4.8); server/index.ts calls it once at startup.
 */
export function startCompanyFxRateCacheRelay(
  pool: ClusterCacheInvalidationOptions["pool"],
  instanceId?: string
): ClusterCacheInvalidationBus {
  relay ??= startClusterCacheInvalidation({
    pool,
    instanceId,
    handlers: {
      "company-fx-rate": (companyId) => void invalidateCompanyFxRateCaches(companyId),
      "company-settings": clearCompanySettingsCache,
      "company-rules": () => void refreshCompanyRules(),
    },
  });
  return relay;
}

/** Releases the relay's LISTEN connection so the pool can close (graceful shutdown). */
export async function stopCompanyFxRateCacheRelay(): Promise<void> {
  const current = relay;
  relay = null;
  await current?.stop();
}

/** Clears this instance's caches and asks every other instance to clear theirs. */
export function invalidateCompanyFxRateCachesEverywhere(companyId: number): number {
  const removed = invalidateCompanyFxRateCaches(companyId);
  if (relay && Number.isSafeInteger(companyId) && companyId > 0) {
    void relay.publish({ kind: "company-fx-rate", companyId });
  }
  return removed;
}

/** After a settings save: clears the company's cached settings here and on every other instance. */
export function clearCompanySettingsCacheEverywhere(companyId: number): void {
  clearCompanySettingsCache(companyId);
  void relay?.publish({ kind: "company-settings", companyId });
}

/** After a company's special rules change: figures computed under the old rules go, here and on every other instance. */
export async function refreshCompanyRulesEverywhere(companyId: number): Promise<void> {
  await refreshCompanyRules();
  invalidateCompanyFxRateCachesEverywhere(companyId);
  await relay?.publish({ kind: "company-rules", companyId });
}
