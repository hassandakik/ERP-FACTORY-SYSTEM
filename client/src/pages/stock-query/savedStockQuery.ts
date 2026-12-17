import { offlineApi } from "@/lib/api/offlineEndpoints";
export interface StockQueryItem {
  id: number;
  code: string;
  name: string;
  active: boolean;
}

export interface SavedStockQueryRead {
  page?: string;
  label: string;
  body: string;
  cachedAt: number;
  expiresAt: number;
  variants?: unknown;
}

/**
 * True when a saved page read was captured with request variants (such as a
 * language header) and so is not the plain representation of that page.
 * Prepared dataset reads carry no variants.
 */
export function hasSavedReadVariants(read: Pick<SavedStockQueryRead, "variants">): boolean {
  return read.variants !== undefined && (!Array.isArray(read.variants) || read.variants.length > 0);
}

export type SavedPageRead = SavedStockQueryRead & { page: string };

/** A read saved from an ordinary ERP page (not a prepared dataset) without request variants. */
export function isPlainSavedPageRead(read: SavedStockQueryRead): read is SavedPageRead {
  return typeof read.page === "string" && !hasSavedReadVariants(read);
}

export function isOfflineStockQueryRoute(path: string, search: string): boolean {
  return path === "/stock-query" || (path === "/stock" && new URLSearchParams(search).get("tab") === "query");
}

function isStockQueryItem(value: unknown): value is StockQueryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StockQueryItem>;
  return (
    Number.isSafeInteger(item.id) &&
    (item.id ?? 0) > 0 &&
    typeof item.code === "string" &&
    typeof item.name === "string" &&
    typeof item.active === "boolean"
  );
}

export function parseSavedStockQuery(read: SavedStockQueryRead, now: number) {
  if (
    (read.page !== "/stock" && read.page !== "/stock-query") ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    (read.variants !== undefined && (!Array.isArray(read.variants) || read.variants.length > 0))
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (url.origin !== "https://offline.invalid" || url.pathname !== offlineApi.stockQueryDirectory || url.hash)
      return null;
    const allowed = new Set(["page", "pageSize", "search", "headerFilters"]);
    for (const key of url.searchParams.keys()) {
      if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) return null;
    }
    const payload = JSON.parse(read.body);
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    if (
      !Number.isSafeInteger(page) ||
      page <= 0 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize <= 0 ||
      payload.page !== page ||
      payload.pageSize !== pageSize ||
      !Number.isSafeInteger(payload.total) ||
      payload.total < 0 ||
      !Number.isSafeInteger(payload.totalPages) ||
      payload.totalPages < 0 ||
      page > Math.max(1, payload.totalPages) ||
      !Array.isArray(payload.data) ||
      payload.data.length > Math.min(pageSize, payload.total) ||
      !payload.data.every(isStockQueryItem)
    )
      return null;
    return {
      page,
      pageSize,
      total: payload.total as number,
      totalPages: payload.totalPages as number,
      search: url.searchParams.get("search") ?? "",
      headerFilters: url.searchParams.get("headerFilters") ?? "",
      items: payload.data as StockQueryItem[],
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}
