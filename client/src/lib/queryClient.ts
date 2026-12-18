import { notifyWorkspaceWrite } from "./workspace-write";
import { installPermissionRevalidationListener } from "./permissionRevalidation";
import { installOfflineBackgroundTransport } from "./offline/offlineBackgroundTransport";
import {
  addCompanyMutationHeaders,
  assertCompanyMutationSnapshot,
  assertCompanyReadSnapshot,
  captureCompanyMutationSnapshot,
  captureCompanyReadSnapshot,
  isCompanyOwnedApiRead,
  type CompanyMutationSnapshot,
} from "./companyCacheScope";
import { QueryClient } from "@tanstack/react-query";
import {
  ACCESS_API_ENDPOINTS,
  STABLE_REFERENCE_API_ENDPOINTS,
  STABLE_SETTINGS_API_ENDPOINTS,
  accessQueryPolicy,
  stableReferenceQueryPolicy,
  stableSettingsQueryPolicy,
} from "./queryPolicies";
import { applyReferenceMutationResponse } from "./referenceMutationCache";
import {
  AUTH_PATHS,
  _CAPACITOR_API_BASE,
  ensureCsrfToken,
  expiredSessionResponse,
  resetCsrfToken,
} from "./queryClientGetAppDate";
import { _sessionExpiredHandled, handlePossibleSessionExpiry, queryClient } from "./queryClientGetQueryFn";
import {
  fetchWithCsrfColdStartStep,
  fetchWithCsrfFactoryStep,
  fetchWithCsrfFallback,
} from "./queryClientFetchWithCsrf";
import { clientLog } from "@/lib/clientLog";

declare global {
  interface Window {
    __csrfFetchPatched?: boolean;
  }
}

export {
  _testOnly_setRedirectFn,
  getAppDate,
  resetCsrfToken,
  setAppTimezone,
  setFactoryAccountingModuleAccess,
} from "./queryClientGetAppDate";
export {
  _testOnly_resetSessionExpired,
  getQueryFn,
  handlePossibleSessionExpiry,
  queryClient,
  verifySessionExpired,
} from "./queryClientGetQueryFn";
export { apiRequest } from "./queryClientApiRequest";
export { apiRequestPrivileged } from "./queryClientApiRequestPrivileged";
export {
  invalidateContainerLandedCostQueries,
  invalidateCustomerBalances,
  keyStartsWith,
} from "./queryClientInvalidation";

function shouldBlockExpiredSessionRequest(pathname: string | null): boolean {
  return _sessionExpiredHandled && !!pathname?.startsWith("/api/") && !AUTH_PATHS.has(pathname);
}

let referenceMutationQueryClient: QueryClient | null = null;
export function _testOnly_isSessionTrafficBlocked() {
  return _sessionExpiredHandled;
}

function requestPathname(input: RequestInfo | URL) {
  let pathname: string | null = null;
  try {
    if (typeof input === "string") {
      pathname = input.startsWith("/") ? input.split("?")[0] : new URL(input, window.location.origin).pathname;
    } else if (input instanceof URL) {
      pathname = input.pathname;
    } else if (input instanceof Request) {
      pathname = new URL(input.url, window.location.origin).pathname;
    }
  } catch {
    /* opaque URL — skip */
  }

  return pathname;
}

/* ── Global fetch interceptor ────────────────────────────────────────────── */
// Wraps window.fetch so that ALL state-changing requests to /api/* (including
// raw fetch() calls in legacy pages, hooks, sync engines, dialogs, etc.) get
// the X-CSRF-Token header automatically. This is the bridge between the new
// CSRF middleware and the ~350 raw fetch sites scattered across the codebase
// — without this, those sites would all need to be migrated to apiRequest()
// before CSRF_ENFORCE=1 could be flipped on. With this, the migration becomes
// invisible. The interceptor:
//   • Only acts on /api/* URLs (relative or same-origin absolute)
//   • Skips /api/csrf-token to avoid recursion
//   • Skips GET/HEAD/OPTIONS
//   • Never overrides an existing X-CSRF-Token header
//   • Falls through cleanly if the token cannot be fetched
//   • Auto-retries once on CSRF_TOKEN_MISMATCH (stale cached token after
//     server restart / session regeneration on Render)
if (typeof window !== "undefined" && !window.__csrfFetchPatched) {
  window.__csrfFetchPatched = true;
  const originalFetch = window.fetch.bind(window);
  installOfflineBackgroundTransport(originalFetch);

  async function fetchWithCsrf(
    input: RequestInfo | URL,
    init?: RequestInit,
    isRetry = false,
    originalWriteScope?: CompanyMutationSnapshot | null
  ): Promise<Response> {
    // Capacitor: prefix relative /api/* paths with the remote server base URL.
    // No-op when VITE_API_BASE_URL is unset (all web builds — zero behavior change).
    if (_CAPACITOR_API_BASE && typeof input === "string" && input.startsWith("/")) {
      input = `${_CAPACITOR_API_BASE}${input}`;
    }

    const pathname = requestPathname(input);
    const method = requestMethod(init, input);
    // Capture at the original user action, before any asynchronous CSRF work.
    // A retry must carry the same scope, not silently adopt the next company.
    const writeScope = resolveWriteScope(originalWriteScope, method, pathname);
    assertCompanyMutationSnapshot(writeScope);
    // The authenticated server session, not the URL, owns company-specific
    // responses. Reject GETs started before or during a company transition.
    // Session/auth/health probes remain available to complete the switch.
    const readScope = captureReadScope(method, pathname);
    if (readScope) assertCompanyReadSnapshot(readScope);

    // Once /api/auth/me has confirmed expiry, stop protected traffic at the
    // browser boundary. This catches React Query, raw fetch(), polling hooks,
    // presence updates, and screen-feed heartbeats without weakening backend
    // authorization or treating ordinary business 401s as logout.
    if (shouldBlockExpiredSessionRequest(pathname)) {
      return expiredSessionResponse();
    }

    const coldStart = fetchWithCsrfColdStartStep(method, pathname);
    if (coldStart.done) return coldStart.value;

    let effectiveInit = init;
    if (writeScope) {
      const headers = requestHeaders(init, input);
      addCompanyMutationHeaders(headers, writeScope);
      effectiveInit = { ...init, headers, credentials: init?.credentials ?? "include" };
    }
    // The browser HTTP cache is also URL-keyed and must not reuse an API
    // representation from an earlier authenticated company session.
    if (readScope) effectiveInit = { ...effectiveInit, cache: "no-store" };
    const factoryStep = fetchWithCsrfFactoryStep(input, pathname, method, effectiveInit);
    if (factoryStep.done) return factoryStep.value;
    effectiveInit = factoryStep.effectiveInit;

    const applyReferenceMutation = async (response: Response) => {
      if (!referenceMutationQueryClient || !pathname) return;
      if (writeScope) {
        try {
          assertCompanyMutationSnapshot(writeScope);
        } catch {
          // The server may already have committed an original-company write.
          // Do not update the *new* company's cache, but preserve its real
          // response so the operator does not mistakenly submit it twice.
          return;
        }
      }
      try {
        if (writeScope) notifyWorkspaceWrite(referenceMutationQueryClient, method, pathname, response);
        await applyReferenceMutationResponse({
          client: referenceMutationQueryClient,
          method,
          pathname,
          response,
        });
      } catch (error) {
        // Cache invalidation must not turn a successful server write into a
        // client failure or trigger a duplicate POST.
        clientLog.warn("[Company] Failed to refresh mutation cache.", error);
      }
    };

    let attemptedMutationWrite = false;
    try {
      const isStateChanging = isStateChangingMethod(method);
      const isApi = isApiPathname(pathname);

      if (isStateChanging && isApi) {
        const newInit = await prepareCsrfWrite(input, effectiveInit);
        if (newInit) {
          assertCompanyMutationSnapshot(writeScope);
          attemptedMutationWrite = true;
          const res = await originalFetch(input, newInit);
          await applyReferenceMutation(res);

          // If the server rejected our token (stale after restart/session regen),
          // clear the cache, fetch a fresh token, and retry exactly once.
          if (!isRetry && res.status === 403 && (await hasCsrfMismatch(res))) {
            resetCsrfToken();
            return fetchWithCsrf(input, init, true, writeScope);
          }
          // Verify session before redirecting — a business 401 must not log users out.
          await handlePossibleSessionExpiry(res, pathname, originalFetch);
          return res;
        }
      }
    } catch (error) {
      // A network exception after sending a voucher/payment has an unknown
      // commit outcome. Never resend it through the fallback path.
      if (attemptedMutationWrite) throw error;
    }
    // GET requests may fall back to a verified per-user/company snapshot only
    // after a real transport failure or the known offline service worker 503.
    // Never replace 401/403/ordinary server failures with cached business data.
    // The try/catch above intentionally tolerates CSRF interceptor failures.
    // A company scope change must never fall through to an unscoped retry.
    assertCompanyMutationSnapshot(writeScope);
    return fetchWithCsrfFallback({
      input,
      method,
      pathname,
      effectiveInit,
      readScope,
      originalFetch,
      applyReferenceMutation,
    });
  }

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => fetchWithCsrf(input, init);
}

referenceMutationQueryClient = queryClient;
installPermissionRevalidationListener(queryClient);

export const STABLE_REFERENCE_QUERY_PREFIXES = STABLE_REFERENCE_API_ENDPOINTS;
export const STABLE_SETTINGS_QUERY_PREFIXES = STABLE_SETTINGS_API_ENDPOINTS;
export const ACCESS_QUERY_PREFIXES = ACCESS_API_ENDPOINTS;

for (const prefix of STABLE_REFERENCE_QUERY_PREFIXES) {
  queryClient.setQueryDefaults([prefix], stableReferenceQueryPolicy);
}
for (const prefix of STABLE_SETTINGS_QUERY_PREFIXES) {
  queryClient.setQueryDefaults([prefix], stableSettingsQueryPolicy);
}
for (const prefix of ACCESS_QUERY_PREFIXES) {
  queryClient.setQueryDefaults([prefix], accessQueryPolicy);
}

async function hasCsrfMismatch(res: Response) {
  try {
    const clone = res.clone();
    const body = await clone.json();
    return body?.code === "CSRF_TOKEN_MISMATCH";
  } catch {
    return false;
  }
}

async function prepareCsrfWrite(input: RequestInfo | URL, effectiveInit: RequestInit | undefined) {
  const existingHeaders = new Headers(effectiveInit?.headers || (input instanceof Request ? input.headers : undefined));
  if (existingHeaders.has("x-csrf-token")) return null;
  const token = await ensureCsrfToken();
  if (!token) return null;
  existingHeaders.set("X-CSRF-Token", token);
  const newInit: RequestInit = { ...effectiveInit, headers: existingHeaders };
  if (newInit.credentials === undefined) newInit.credentials = "include";
  return newInit;
}

function captureReadScope(method: string, pathname: string | null) {
  return method === "GET" && pathname && isCompanyOwnedApiRead(pathname) ? captureCompanyReadSnapshot() : null;
}

function isApiPathname(pathname: string | null) {
  return !!pathname && pathname.startsWith("/api/") && pathname !== "/api/csrf-token";
}

function isStateChangingMethod(method: string) {
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}

function requestHeaders(init: RequestInit | undefined, input: RequestInfo | URL) {
  return new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
}

function requestMethod(init: RequestInit | undefined, input: RequestInfo | URL) {
  return (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
}

function resolveWriteScope(
  originalWriteScope: CompanyMutationSnapshot | null | undefined,
  method: string,
  pathname: string | null
) {
  return originalWriteScope === undefined ? captureCompanyMutationSnapshot(method, pathname ?? "") : originalWriteScope;
}
