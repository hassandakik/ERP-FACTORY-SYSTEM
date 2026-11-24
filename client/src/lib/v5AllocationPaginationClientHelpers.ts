// Extracted from ./v5AllocationPaginationClient.ts
import { hasUnloadedPages, readPageMetadata } from "./progressivePagination";
import { DEFAULT_LIMIT, type V5AllocationData, type V5AllocationRow } from "./v5AllocationPaginationClientTypes";

export function highestCachedPage(pageCache: Map<number, V5AllocationData>): number {
  let highest = 0;
  for (const page of pageCache.keys()) highest = Math.max(highest, page);
  return highest;
}

export function mergePageCache(pageCache: Map<number, V5AllocationData>, latest: V5AllocationData): V5AllocationData {
  const rows: V5AllocationRow[] = [];
  const seenCodes = new Set<string>();
  const productNames: Record<string, string> = {};

  for (const [, data] of Array.from(pageCache.entries()).sort(([a], [b]) => a - b)) {
    Object.assign(productNames, data.productNames || {});
    for (const row of data.rows || []) {
      if (seenCodes.has(row.articleCode)) continue;
      seenCodes.add(row.articleCode);
      rows.push(row);
    }
  }

  const highest = highestCachedPage(pageCache);
  const metadata = readPageMetadata(latest, highest || 1, DEFAULT_LIMIT);
  return {
    ...latest,
    rows,
    productNames,
    page: highest || 1,
    limit: DEFAULT_LIMIT,
    hasPreviousPage: false,
    // A missing page count means "no known next page", not "page zero".
    hasNextPage: hasUnloadedPages(metadata, highest),
  };
}

/** Replaces the envelope body with the merged table the allocation page consumes. */
export function allocationResponse(response: Response, data: V5AllocationData): Response {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function createProgressRoot(): HTMLDivElement {
  const progressRoot = document.createElement("div");
  progressRoot.id = "erp-v5-allocation-progress";
  progressRoot.dataset.testid = "v5-allocation-progress";
  progressRoot.setAttribute("role", "status");
  progressRoot.setAttribute("aria-live", "polite");
  Object.assign(progressRoot.style, {
    position: "fixed",
    left: "50%",
    bottom: "18px",
    transform: "translateX(-50%)",
    zIndex: "1000",
    display: "none",
    alignItems: "center",
    padding: "7px 10px",
    border: "1px solid hsl(var(--border))",
    borderRadius: "10px",
    background: "hsl(var(--background))",
    color: "hsl(var(--foreground))",
    boxShadow: "0 8px 28px rgba(0, 0, 0, 0.14)",
    fontSize: "12px",
    fontWeight: "600",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  });
  document.body.appendChild(progressRoot);
  return progressRoot;
}

export function scrollHost(event: Event): HTMLElement | null {
  if (event.target instanceof HTMLElement) return event.target;
  const scrolling = document.scrollingElement;
  return scrolling instanceof HTMLElement ? scrolling : null;
}
