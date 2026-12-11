// Extracted from ./requestStormGuard.ts: the read cache and in-flight GET registry.
import { companyReadCacheIdentity } from "./companyCacheScope";
import { shouldClearBandwidthEntry, type BandwidthInvalidationScope } from "./bandwidthInvalidationPolicy";
import {
  CONDITIONAL_REVALIDATION_MS,
  HIDDEN_TAB_STALE_MS,
  MAX_CACHEABLE_RESPONSE_BYTES,
  generationForScope,
  responseCache,
  trimCache,
  type CacheRule,
  type CachedApiResponse,
} from "./requestStormGuardAcquireGetSlot";
import type { SharedRequestLifetime } from "./requestStormGuardHelpers";

export const inFlightGets = new Map<string, Promise<Response>>();
export const inFlightLifetimes = new Map<string, SharedRequestLifetime>();

export function getCachedResponse(key: string): Response | null {
  const cached = responseCache.get(key);
  if (!cached) return null;

  const now = Date.now();
  const mayUseStale = typeof document !== "undefined" && document.visibilityState === "hidden";
  const validUntil = mayUseStale ? cached.staleUntil : cached.expiresAt;

  if (now > validUntil) {
    if (now > cached.revalidateUntil) responseCache.delete(key);
    return null;
  }

  cached.lastUsedAt = now;
  return cached.response.clone();
}

export function getRevalidationEntry(key: string): CachedApiResponse | null {
  const cached = responseCache.get(key);
  if (!cached) return null;
  const now = Date.now();
  if (!cached.etag || now > cached.revalidateUntil) {
    if (now > cached.revalidateUntil) responseCache.delete(key);
    return null;
  }
  cached.lastUsedAt = now;
  return cached;
}

export function refreshRevalidatedEntry(cached: CachedApiResponse, rule: CacheRule): Response {
  const now = Date.now();
  cached.expiresAt = now + rule.ttlMs;
  cached.staleUntil = now + Math.max(rule.ttlMs, HIDDEN_TAB_STALE_MS);
  cached.revalidateUntil = now + Math.max(rule.ttlMs, CONDITIONAL_REVALIDATION_MS);
  cached.lastUsedAt = now;
  return cached.response.clone();
}

export function cacheResponse(key: string, response: Response, rule: CacheRule, generationAtStart: number): void {
  if (!key.startsWith(`${companyReadCacheIdentity()}|`)) return;
  if (rule.ttlMs <= 0 || !response.ok || generationAtStart !== generationForScope(rule.scope)) return;

  const rawLength = response.headers.get("content-length");
  const responseBytes = rawLength ? Number(rawLength) : 0;
  if (Number.isFinite(responseBytes) && responseBytes > MAX_CACHEABLE_RESPONSE_BYTES) return;

  const now = Date.now();
  responseCache.set(key, {
    response: response.clone(),
    expiresAt: now + rule.ttlMs,
    staleUntil: now + Math.max(rule.ttlMs, HIDDEN_TAB_STALE_MS),
    revalidateUntil: now + Math.max(rule.ttlMs, CONDITIONAL_REVALIDATION_MS),
    lastUsedAt: now,
    etag: response.headers.get("etag"),
    scope: rule.scope,
  });
  trimCache();
}

export function clearReadCache(scope: BandwidthInvalidationScope = "all"): void {
  const now = Date.now();
  for (const [key, cached] of responseCache) {
    if (scope !== "all" && !shouldClearBandwidthEntry(cached.scope, scope)) continue;
    if (!cached.etag || now > cached.revalidateUntil) {
      responseCache.delete(key);
      continue;
    }
    // Keep the representation only as a validator. The next read must contact
    // the authenticated server and can reuse the body solely after a 304.
    cached.expiresAt = 0;
    cached.staleUntil = 0;
    cached.lastUsedAt = now;
  }
}
