import {
  resolveFetchUrl as resolveUrl,
  fetchRequestMethod as methodOf,
  replaceFetchInputUrl as replaceInputUrl,
  fetchQueryCacheKey,
} from "./fetchRequestUtils";
import { queryClient } from "./queryClient";
import { hasLoadedEveryRow, isPageOutOfRange, readActiveCompanyScope, readPageMetadata } from "./progressivePagination";
import {
  AUTOLOAD_THRESHOLD_PX,
  DEFAULT_LIMIT,
  ENDPOINT,
  ROUTE,
  type PaginationMeta,
  type V5AllocationData,
} from "./v5AllocationPaginationClientTypes";
import {
  allocationResponse,
  createProgressRoot,
  highestCachedPage,
  mergePageCache,
  scrollHost,
} from "./v5AllocationPaginationClientHelpers";
import { shellText } from "@/i18n/catalog/shell";

export type { V5AllocationRow, V5AllocationData } from "./v5AllocationPaginationClientTypes";
export { fetchAllV5AllocationData } from "./v5AllocationPaginationClientFetchAll";

declare global {
  interface Window {
    __erpV5AllocationPaginationInstalled?: boolean;
  }
}

if (typeof window !== "undefined" && !window.__erpV5AllocationPaginationInstalled) {
  window.__erpV5AllocationPaginationInstalled = true;

  const previousFetch = window.fetch.bind(window);
  const pageCache = new Map<number, V5AllocationData>();
  let activeMeta: PaginationMeta | null = null;
  let activeBaseKey = "";
  let pendingPage: number | null = null;
  let loadingMore = false;
  let negativeOnlyMode = false;
  let wasOnRoute = window.location.pathname === ROUTE;
  let progressRoot: HTMLDivElement | null = null;

  function baseKey(url: URL): string {
    // The server identifies the company through a cookie, not the URL.
    // Keep the active company in the key to avoid cross-company cache reuse.
    return fetchQueryCacheKey(
      url,
      ["pagination", "page", "limit", "pageSize", "offset", "fullAction"],
      readActiveCompanyScope()
    );
  }

  function hasFocusedDeepLink(): boolean {
    const params = new URLSearchParams(window.location.search);
    return params.has("proformaId") || params.get("openEdit") === "true";
  }

  function shouldPaginate(input: RequestInfo | URL, init?: RequestInit): { url: URL; key: string } | null {
    if (methodOf(input, init) !== "GET" || window.location.pathname !== ROUTE) return null;
    const url = resolveUrl(input);
    if (!url || url.pathname !== ENDPOINT || url.searchParams.get("fullAction") === "1") return null;

    // Rare workflows that require the complete model deliberately keep the
    // legacy response: focused deep links and the global Negative Only mode.
    if (negativeOnlyMode || hasFocusedDeepLink()) return null;
    return { url, key: baseKey(url) };
  }

  function refetchAllocation(): void {
    void queryClient.invalidateQueries({
      predicate: (query) => Array.isArray(query.queryKey) && query.queryKey[0] === ENDPOINT,
      refetchType: "active",
    });
  }

  function clearProgressState(): void {
    activeMeta = null;
    activeBaseKey = "";
    pendingPage = null;
    loadingMore = false;
    pageCache.clear();
  }

  function highestLoadedPage(): number {
    return highestCachedPage(pageCache);
  }

  function mergeCachedPages(latest: V5AllocationData): V5AllocationData {
    return mergePageCache(pageCache, latest);
  }

  function ensureProgress(): HTMLDivElement {
    if (progressRoot?.isConnected) return progressRoot;
    progressRoot = createProgressRoot();
    return progressRoot;
  }

  function renderProgress(): void {
    const root = ensureProgress();
    // Held in a local and tested inline so the null check narrows: through a
    // separate `shouldHide` boolean TypeScript cannot see that activeMeta is
    // non-null past the early return.
    const meta = activeMeta;
    if (
      !meta ||
      window.location.pathname !== ROUTE ||
      negativeOnlyMode ||
      hasFocusedDeepLink() ||
      meta.totalPages === null ||
      meta.totalPages <= 1 ||
      hasLoadedEveryRow(meta.total, meta.loadedCount)
    ) {
      root.style.display = "none";
      return;
    }

    root.style.display = "flex";
    // `total` is non-null here: a null total hides the indicator above.
    const total = meta.total ?? meta.loadedCount;
    root.textContent = loadingMore
      ? shellText("shell.loadingMoreOfProducts", { loadedCount: meta.loadedCount, total })
      : shellText("shell.productsLoadedScroll", { loadedCount: meta.loadedCount, total });
  }

  function requestNextPage(): void {
    const meta = activeMeta;
    if (!meta || loadingMore) return;
    // Without a reported page count there is no known next page to ask for.
    if (meta.totalPages === null) return;
    const nextPage = highestLoadedPage() + 1;
    if (nextPage <= 1 || nextPage > meta.totalPages) return;
    pendingPage = nextPage;
    loadingMore = true;
    renderProgress();
    refetchAllocation();
  }

  function handleProgressiveScroll(event: Event): void {
    const meta = activeMeta;
    if (!meta || loadingMore || hasLoadedEveryRow(meta.total, meta.loadedCount)) return;
    const host = scrollHost(event);
    if (!host) return;

    const isDocumentHost =
      host === document.scrollingElement || host === document.documentElement || host === document.body;
    if (!isDocumentHost && host.scrollHeight < 600) return;

    const remaining = host.scrollHeight - host.scrollTop - host.clientHeight;
    if (remaining <= AUTOLOAD_THRESHOLD_PX) requestNextPage();
  }

  // Set below; lets the route poll stop itself once the page is gone.
  let routePoll: ReturnType<typeof setInterval> | undefined;

  function handleRouteState(): void {
    // The poll and the queued route callbacks can outlive the page (for
    // example a test environment torn down while the interval is pending).
    // `typeof` never throws, unlike a bare `window` reference.
    if (typeof window === "undefined") {
      if (routePoll !== undefined) clearInterval(routePoll);
      routePoll = undefined;
      return;
    }
    const onRoute = window.location.pathname === ROUTE;
    if (!onRoute && wasOnRoute) {
      negativeOnlyMode = false;
      clearProgressState();
    }
    wasOnRoute = onRoute;
    renderProgress();
  }

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const match = shouldPaginate(input, init);
    if (!match) return previousFetch(input, init);

    if (match.key !== activeBaseKey) {
      clearProgressState();
      activeBaseKey = match.key;
    }

    const requestedPage = pendingPage ?? 1;
    if (requestedPage === 1) pageCache.clear();

    match.url.searchParams.set("pagination", "1");
    match.url.searchParams.set("page", String(requestedPage));
    match.url.searchParams.set("limit", String(DEFAULT_LIMIT));

    let response: Response;
    try {
      response = await previousFetch(replaceInputUrl(input, match.url), init);
    } catch (error) {
      pendingPage = null;
      loadingMore = false;
      renderProgress();
      throw error;
    }

    if (!response.ok) {
      pendingPage = null;
      loadingMore = false;
      renderProgress();
      return response;
    }

    try {
      const payload = (await response.clone().json()) as V5AllocationData;
      if (!payload || !Array.isArray(payload.rows) || payload.total === undefined) {
        pendingPage = null;
        loadingMore = false;
        return response;
      }

      const pageMeta = readPageMetadata(payload, requestedPage, DEFAULT_LIMIT);

      if (isPageOutOfRange(pageMeta)) {
        // The requested page no longer exists — the filter narrowed or rows
        // were removed under us. Clamp to the last real page and refetch, but
        // answer from the pages already loaded instead of letting the empty
        // out-of-range envelope blank the table for a frame.
        pendingPage = pageMeta.totalPages;
        loadingMore = false;
        queueMicrotask(refetchAllocation);
        const anchor = pageCache.get(highestLoadedPage()) ?? payload;
        return allocationResponse(response, mergeCachedPages(anchor));
      }

      pageCache.set(pageMeta.page, payload);
      const merged = mergeCachedPages(payload);
      pendingPage = null;
      loadingMore = false;
      activeMeta = {
        key: match.key,
        page: highestLoadedPage() || pageMeta.page,
        limit: pageMeta.limit,
        total: pageMeta.total,
        totalPages: pageMeta.totalPages,
        loadedCount: merged.rows.length,
      };
      renderProgress();

      return allocationResponse(response, merged);
    } catch {
      pendingPage = null;
      loadingMore = false;
      renderProgress();
      return response;
    }
  };

  document.addEventListener("scroll", handleProgressiveScroll, true);

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-testid]") : null;
    if (target?.getAttribute("data-testid") !== "button-v5-toggle-negative-only") return;
    negativeOnlyMode = !negativeOnlyMode;
    clearProgressState();
    renderProgress();
    queueMicrotask(refetchAllocation);
  });

  window.addEventListener("popstate", handleRouteState);
  const originalPushState = history.pushState.bind(history);
  history.pushState = (...args) => {
    originalPushState(...args);
    queueMicrotask(handleRouteState);
  };
  const originalReplaceState = history.replaceState.bind(history);
  history.replaceState = (...args) => {
    originalReplaceState(...args);
    queueMicrotask(handleRouteState);
  };

  routePoll = setInterval(handleRouteState, 1000);
}
