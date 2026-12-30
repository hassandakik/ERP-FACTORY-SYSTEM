import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "../companyCacheScope";
import { mayFallbackToOfflinePage } from "./offlinePageResponsePolicy";
import { API_PATH_PREFIX } from "@/lib/api/offlineEndpoints";

export async function prepareOfflinePageTransport(
  input: RequestInfo | URL,
  effectiveInit: RequestInit | undefined,
  readScope: CompanyReadSnapshot | null
) {
  const method = "GET";
  const exactReadUrl =
    method === "GET" && typeof input === "string" && input.startsWith(API_PATH_PREFIX) ? input : null;
  // Phase 2: the broad read cache is independently dormant with the existing
  // global flag. The request is still authorized by the normal server boundary.
  const pageModule = readScope ? await import("./offlinePageSnapshots") : null;
  const pageContext = pageModule?.pageReadContext(input, effectiveInit, readScope) ?? null;
  const capturePage = !!(pageContext && pageModule?.mayCapturePage(pageContext));
  if (capturePage) {
    const headers = new Headers(effectiveInit?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("X-ERP-Offline-Read", "1");
    effectiveInit = { ...effectiveInit, headers };
  }
  const fromOfflineRead = async (): Promise<Response | null> => {
    if (effectiveInit?.signal?.aborted) return null;
    if (pageContext && pageModule) {
      const page = await pageModule.readPageResponse(pageContext);
      if (readScope) assertCompanyReadSnapshot(readScope);
      if (page) return page;
    }
    if (!exactReadUrl) return null;
    const { readColdStartIdentityResponse, readPreparedOfflineResponse } = await import("./offlineReadCache");
    // A read-only cold start (plan batch 5) also answers the identity reads from its sealed ticket.
    const cached =
      readColdStartIdentityResponse(method, exactReadUrl) ?? (await readPreparedOfflineResponse(method, exactReadUrl));
    if (readScope) assertCompanyReadSnapshot(readScope);
    return cached;
  };
  async function handleResponse(fallbackRes: Response) {
    if (mayFallbackToOfflinePage(Boolean(exactReadUrl || pageContext), fallbackRes)) {
      const { isServiceWorkerOfflineResponse } = await import("./offlineReadCache");
      if (pageContext || (await isServiceWorkerOfflineResponse(fallbackRes))) {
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
    return null;
  }
  return { init: effectiveInit, fromOfflineRead, handleResponse };
}
