// Extracted from ./queryClient.ts
import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "./companyCacheScope";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { getRealtimeClientId } from "./realtimeClientIdentity";
import { factoryPageOwnsAccountsAllRead, factoryPageOwnsSharedAccountingRead } from "./factoryClientAccess";
import { coldStartReadOnlyActive, coldStartReadOnlyResponse } from "./offline/coldStartState";
import {
  emptyAccountsEnvelopeResponse,
  emptyJsonArrayResponse,
  factoryAccountingModuleAccess,
  isFactoryAccountingRead,
  isFactoryAccountsAllRead,
} from "./queryClientGetAppDate";
import { handlePossibleSessionExpiry } from "./queryClientGetQueryFn";
import { recoverDeploymentRead } from "./deploymentReadRecovery";

/** Session writes a read-only cold-start viewer may still make (sign in / out). */
const COLD_START_ALLOWED_WRITES = new Set(["/api/auth/login", "/api/auth/logout", "/api/csrf-token"]);

export function fetchWithCsrfColdStartStep(
  method: string,
  pathname: string | null
): { done: true; value: Response } | { done: false } {
  // Plan batch 5 (decision 10): a laptop that reaches neither the cloud nor
  // the factory server is a read-only viewer. Every write is refused here,
  // before it can be sent or queued anywhere. Signing in again is allowed.
  if (
    OFFLINE_MODE_ENABLED &&
    coldStartReadOnlyActive() &&
    !["GET", "HEAD", "OPTIONS"].includes(method) &&
    !!pathname &&
    pathname.startsWith("/api/") &&
    !COLD_START_ALLOWED_WRITES.has(pathname)
  ) {
    return { done: true as const, value: coldStartReadOnlyResponse() };
  }
  return { done: false as const };
}

export function fetchWithCsrfFactoryStep(
  input: RequestInfo | URL,
  pathname: string | null,
  method: string,
  effectiveInit: RequestInit | undefined
): { done: true; value: Response } | { done: false; effectiveInit: RequestInit | undefined } {
  // Factory pages reuse a small set of shared ERP accounting/inventory APIs.
  // Mark every API request made while the browser is on a Factory route,
  // including raw fetch() calls, so the server can enforce the Factory page/tab
  // that owns the shared endpoint instead of trusting React visibility.
  const isFactoryUiRequest =
    !!pathname &&
    pathname.startsWith("/api/") &&
    pathname !== "/api/csrf-token" &&
    window.location.pathname.startsWith("/factory/");
  if (
    isFactoryUiRequest &&
    isFactoryAccountingRead(pathname, method) &&
    (factoryAccountingModuleAccess === false || !factoryPageOwnsSharedAccountingRead(window.location.pathname))
  ) {
    return { done: true as const, value: emptyJsonArrayResponse() };
  }
  if (
    isFactoryUiRequest &&
    isFactoryAccountsAllRead(pathname, method) &&
    (factoryAccountingModuleAccess === false || !factoryPageOwnsAccountsAllRead(window.location.pathname))
  ) {
    return { done: true as const, value: emptyAccountsEnvelopeResponse() };
  }

  if (isFactoryUiRequest) {
    const factoryHeaders = new Headers(
      effectiveInit?.headers || (input instanceof Request ? input.headers : undefined)
    );
    factoryHeaders.set("X-App-Mode", "factory");
    factoryHeaders.set("X-Factory-Page", window.location.pathname);
    effectiveInit = { ...effectiveInit, headers: factoryHeaders };
    if (effectiveInit.credentials === undefined) effectiveInit.credentials = "include";
  }

  // Tag same-origin API work with this loaded tab's realtime identity. The
  // server uses it only for mutation types whose local cache is already
  // updated, so it can avoid immediately echoing the same work back over WS.
  if (pathname?.startsWith("/api/") && pathname !== "/api/csrf-token") {
    const realtimeHeaders = new Headers(
      effectiveInit?.headers || (input instanceof Request ? input.headers : undefined)
    );
    realtimeHeaders.set("X-Realtime-Client-Id", getRealtimeClientId());
    effectiveInit = { ...effectiveInit, headers: realtimeHeaders };
    if (effectiveInit.credentials === undefined) effectiveInit.credentials = "include";
  }
  return { done: false as const, effectiveInit };
}

export interface FetchWithCsrfFallbackArgs {
  input: RequestInfo | URL;
  method: string;
  pathname: string | null;
  effectiveInit: RequestInit | undefined;
  readScope: CompanyReadSnapshot | null;
  originalFetch: typeof fetch;
  applyReferenceMutation: (response: Response) => Promise<void>;
}

export async function fetchWithCsrfFallback({
  input,
  method,
  pathname,
  effectiveInit,
  readScope,
  originalFetch,
  applyReferenceMutation,
}: FetchWithCsrfFallbackArgs): Promise<Response> {
  const exactReadUrl = method === "GET" && typeof input === "string" && input.startsWith("/api/") ? input : null;
  // Phase 2: the broad read cache is independently dormant with the existing
  // global flag. The request is still authorized by the normal server boundary.
  const pageModule = OFFLINE_MODE_ENABLED && method === "GET" && readScope
    ? await import("./offline/offlinePageSnapshots") : null;
  const pageContext = pageModule?.pageReadContext(input, effectiveInit, readScope) ?? null;
  const capturePage = !!(pageContext && pageModule?.mayCapturePage(pageContext));
  if (capturePage) {
    const headers = new Headers(effectiveInit?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("X-ERP-Offline-Read", "1");
    effectiveInit = { ...effectiveInit, headers };
  }
  const fromOfflineRead = async (): Promise<Response | null> => {
    if (!OFFLINE_MODE_ENABLED || effectiveInit?.signal?.aborted) return null;
    if (pageContext && pageModule) {
      const page = await pageModule.readPageResponse(pageContext);
      if (readScope) assertCompanyReadSnapshot(readScope);
      if (page) return page;
    }
    if (!exactReadUrl) return null;
    const { readColdStartIdentityResponse, readPreparedOfflineResponse } = await import("./offline/offlineReadCache");
    // A read-only cold start (plan batch 5) also answers the identity reads from its sealed ticket.
    const cached =
      readColdStartIdentityResponse(method, exactReadUrl) ?? (await readPreparedOfflineResponse(method, exactReadUrl));
    if (readScope) assertCompanyReadSnapshot(readScope);
    return cached;
  };
  let fallbackRes: Response;
  try {
    fallbackRes = await recoverDeploymentRead({
      send: () => originalFetch(input, effectiveInit),
      method,
      pathname,
      signal: effectiveInit?.signal ?? (input instanceof Request ? input.signal : undefined),
      assertCurrent: readScope ? () => assertCompanyReadSnapshot(readScope) : undefined,
      online: () => typeof navigator === "undefined" || navigator.onLine,
    });
    if (readScope) assertCompanyReadSnapshot(readScope);
  } catch (error) {
    const networkFailure =
      error instanceof TypeError || (error instanceof DOMException && error.name === "NetworkError");
    if (networkFailure) {
      const cached = await fromOfflineRead();
      if (cached) return cached;
    }
    throw error;
  }
  if (OFFLINE_MODE_ENABLED && (exactReadUrl || pageContext) && [502, 503, 504].includes(fallbackRes.status)) {
    const { isServiceWorkerOfflineResponse } = await import("./offline/offlineReadCache");
    if (pageContext || await isServiceWorkerOfflineResponse(fallbackRes)) {
      const cached = await fromOfflineRead();
      if (cached) return cached;
    }
  }
  if (pageModule && pageContext) {
    if ([401, 403, 404, 410].includes(fallbackRes.status)) {
      await pageModule.discardPageResponse(pageContext, fallbackRes.status === 401 || fallbackRes.status === 403);
    } else if (fallbackRes.status === 200 && fallbackRes.headers.has("X-ERP-Offline-Read-Scope")) {
      // Start the clone before returning the live response. Storage failures
      // are deliberately invisible to normal online reads.
      void pageModule.savePageResponse(pageContext, fallbackRes.clone());
    } else if (capturePage && fallbackRes.status === 200) {
      // A formerly eligible URL may now be pinned to a different company or
      // excluded by the server policy. Never keep its old page representation.
      await pageModule.discardPageResponse(pageContext);
    }
  }
  await applyReferenceMutation(fallbackRes);
  await handlePossibleSessionExpiry(fallbackRes, pathname, originalFetch);
  if (readScope) assertCompanyReadSnapshot(readScope);
  return fallbackRes;
}
