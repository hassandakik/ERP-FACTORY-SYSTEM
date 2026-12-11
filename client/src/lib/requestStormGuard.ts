import { isAbortError } from "./abortError";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot, isCompanyOwnedApiRead } from "./companyCacheScope";
import {
  BANDWIDTH_INVALIDATION_CHANNEL,
  getBandwidthInvalidationScope,
  registerBandwidthCacheInvalidator,
  type BandwidthInvalidationMessage,
  type BandwidthInvalidationScope,
} from "./bandwidthInvalidationPolicy";
import { resolveFetchUrl as resolveRequestUrl, fetchRequestMethod as requestMethod } from "./fetchRequestUtils";
import {
  API_GET_TIMEOUT_MS,
  acquireGetSlot,
  buildRequestKey,
  bumpWriteGeneration,
  cacheRuleFor,
  generationForScope,
  requestHeaders,
  requestSignal,
  shouldBypass,
  shouldDeferUntilVisible,
  type CacheRule,
  type CachedApiResponse,
} from "./requestStormGuardAcquireGetSlot";
import { waitUntilVisible, SharedRequestLifetime, waitForSharedResponse } from "./requestStormGuardHelpers";
import {
  cacheResponse,
  clearReadCache,
  getCachedResponse,
  getRevalidationEntry,
  inFlightGets,
  inFlightLifetimes,
  refreshRevalidatedEntry,
} from "./requestStormGuardReadCache";
function forwardRequestInit(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  signal: AbortSignal,
  etag?: string | null
): RequestInit {
  const headers = requestHeaders(input, init);
  if (etag && !headers.has("if-none-match")) headers.set("If-None-Match", etag);
  return { ...(init ?? {}), headers, signal };
}

type OriginalFetch = typeof window.fetch;

/** Writes invalidate the affected read scope both before and after they run. */
async function forwardWrite(
  originalFetch: OriginalFetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  url: URL,
  invalidate: (scope: BandwidthInvalidationScope) => void
): Promise<Response> {
  const invalidationScope = getBandwidthInvalidationScope(url.pathname);
  invalidate(invalidationScope);
  try {
    return await originalFetch(input, init);
  } finally {
    invalidate(invalidationScope);
  }
}

interface GuardedGet {
  originalFetch: OriginalFetch;
  input: RequestInfo | URL;
  init: RequestInit | undefined;
  url: URL;
}

interface GuardedGetRequest extends GuardedGet {
  key: string;
  readSnapshot: ReturnType<typeof captureCompanyReadSnapshot> | null;
  signal: AbortSignal | null | undefined;
}

/** Company-owned reads must still belong to the company they started in. */
function assertRequestSnapshot({ readSnapshot }: GuardedGetRequest): void {
  if (readSnapshot) assertCompanyReadSnapshot(readSnapshot);
}

// An internal abort belongs to whoever cancelled, never to this caller. If a
// shared request dies for any reason other than this caller's own signal,
// issue a fresh request rather than reporting a failure nobody asked for.
function runUnshared({ originalFetch, input, init, readSnapshot }: GuardedGetRequest): Promise<Response> {
  if (readSnapshot) assertCompanyReadSnapshot(readSnapshot);
  return originalFetch(input, init);
}

async function shareOrRetry(
  request: GuardedGetRequest,
  promise: Promise<Response>,
  lifetime: SharedRequestLifetime | undefined
): Promise<Response> {
  try {
    const response = await waitForSharedResponse(promise, request.signal, lifetime);
    if (request.readSnapshot) assertCompanyReadSnapshot(request.readSnapshot);
    return response;
  } catch (error) {
    if (request.signal?.aborted || !isAbortError(error)) throw error;
    return runUnshared(request);
  }
}

/** A 304 refreshes the revalidated copy (expired at once if a write raced it); a fresh response may be cached. */
function settleSlotResponse(
  key: string,
  response: Response,
  rule: CacheRule | null | undefined,
  revalidationEntry: CachedApiResponse | null,
  generationAtStart: number
): Response {
  if (response.status === 304 && rule && revalidationEntry) {
    const cached = refreshRevalidatedEntry(revalidationEntry, rule);
    if (generationAtStart !== generationForScope(rule.scope)) {
      revalidationEntry.expiresAt = 0;
      revalidationEntry.staleUntil = 0;
    }
    return cached;
  }
  if (rule) cacheResponse(key, response, rule, generationAtStart);

  return response;
}

/** Fetch through a queue slot with a timeout; a 304 refreshes the cached copy, a fresh 2xx may be cached. */
async function fetchInSlot(
  request: GuardedGetRequest,
  lifetime: SharedRequestLifetime,
  rule: CacheRule | null | undefined,
  revalidationEntry: CachedApiResponse | null,
  generationAtStart: number
): Promise<Response> {
  const { originalFetch, input, init, url, key } = request;
  if (shouldDeferUntilVisible(url.pathname, rule?.ttlMs ?? 0)) await waitUntilVisible(lifetime.controller.signal);
  assertRequestSnapshot(request);
  const release = await acquireGetSlot(lifetime.controller.signal);
  let requestTimeout: number | undefined;
  try {
    assertRequestSnapshot(request);
    // Race the request itself: some browser/proxy fetch wrappers do not
    // settle immediately on abort. The queue slot must still be released.
    const response = await Promise.race([
      originalFetch(input, forwardRequestInit(input, init, lifetime.controller.signal, revalidationEntry?.etag)),
      new Promise<never>((_resolve, reject) => {
        requestTimeout = window.setTimeout(() => {
          lifetime.controller.abort();
          reject(new Error(`Request timed out: ${url.pathname}`));
        }, API_GET_TIMEOUT_MS);
      }),
    ]);
    assertRequestSnapshot(request);
    // The response exists; its body is still unread. Any later abort would
    // tear that stream down under the caller, so disarm before handing over.
    lifetime.disarm();
    return settleSlotResponse(key, response, rule, revalidationEntry, generationAtStart);
  } finally {
    if (requestTimeout !== undefined) window.clearTimeout(requestTimeout);
    release();
  }
}

/** Start a new shared GET that later identical reads can join. */
function startSharedGet(request: GuardedGetRequest): Promise<Response> {
  const { key, url } = request;
  const rule = cacheRuleFor(url.pathname);
  const revalidationEntry = rule ? getRevalidationEntry(key) : null;
  const lifetime = new SharedRequestLifetime();
  lifetime.acquire();
  const generationAtStart = rule ? generationForScope(rule.scope) : 0;
  const requestPromise = fetchInSlot(request, lifetime, rule, revalidationEntry, generationAtStart).finally(() => {
    lifetime.disarm();
    inFlightGets.delete(key);
    inFlightLifetimes.delete(key);
  });

  inFlightGets.set(key, requestPromise);
  inFlightLifetimes.set(key, lifetime);
  return shareOrRetry(request, requestPromise, lifetime);
}

/** Company-scoped GET: served from cache, joined to an identical in-flight read, or started fresh. */
async function guardedGet(get: GuardedGet): Promise<Response> {
  const { originalFetch, input, init, url } = get;
  const readSnapshot = isCompanyOwnedApiRead(url.pathname) ? captureCompanyReadSnapshot() : null;
  if (readSnapshot) assertCompanyReadSnapshot(readSnapshot);
  const headers = requestHeaders(input, init);
  if (shouldBypass(url.pathname, headers, input, init)) return originalFetch(input, init);

  const key = buildRequestKey(url, headers);
  const cached = getCachedResponse(key);
  if (cached) return cached;

  const request: GuardedGetRequest = { ...get, key, readSnapshot, signal: requestSignal(input, init) };
  const existing = inFlightGets.get(key);
  const existingLifetime = inFlightLifetimes.get(key);
  // A request that has already been abandoned is doomed: its controller is
  // aborted and only the rejection is still in flight. Joining it would hand
  // this caller that abort, so start over instead.
  if (existing && !existingLifetime?.isAbandoned) {
    existingLifetime?.acquire();
    return shareOrRetry(request, existing, existingLifetime);
  }
  if (existing) return runUnshared(request);
  return startSharedGet(request);
}

export function installRequestStormGuard(): void {
  if (
    typeof window === "undefined" ||
    (window as unknown as (Window & typeof globalThis) & { __requestStormGuardInstalled: boolean })
      .__requestStormGuardInstalled
  )
    return;
  (
    window as unknown as (Window & typeof globalThis) & { __requestStormGuardInstalled: true }
  ).__requestStormGuardInstalled = true;

  const originalFetch = window.fetch.bind(window);
  const invalidationChannel =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(BANDWIDTH_INVALIDATION_CHANNEL) : null;

  invalidationChannel?.addEventListener("message", (event: MessageEvent<BandwidthInvalidationMessage>) => {
    if (event.data?.type !== "invalidate") return;
    bumpWriteGeneration(event.data.scope);
    clearReadCache(event.data.scope);
  });

  const invalidate = (scope: BandwidthInvalidationScope) => {
    bumpWriteGeneration(scope);
    clearReadCache(scope);
    invalidationChannel?.postMessage({ type: "invalidate", scope } satisfies BandwidthInvalidationMessage);
  };

  // Writes from other sessions reach this tab as a realtime message, never as a
  // local request. Let that path drop these snapshots synchronously, before the
  // refetch it triggers would otherwise be served from them.
  registerBandwidthCacheInvalidator((scope) => {
    bumpWriteGeneration(scope);
    clearReadCache(scope);
  });

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = requestMethod(input, init);
    const url = resolveRequestUrl(input);

    if (!url || !url.pathname.startsWith("/api/")) return originalFetch(input, init);

    if (method !== "GET") {
      if (method === "HEAD" || method === "OPTIONS") return originalFetch(input, init);
      return forwardWrite(originalFetch, input, init, url, invalidate);
    }
    return guardedGet({ originalFetch, input, init, url });
  };
}

installRequestStormGuard();
