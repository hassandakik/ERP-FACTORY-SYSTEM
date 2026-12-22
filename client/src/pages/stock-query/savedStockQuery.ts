import { API } from "@/lib/api/endpoints";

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

function validStockQueryPage(payload: Record<string, unknown>, page: number, pageSize: number): boolean {
  return (
    Number.isSafeInteger(page) &&
    page > 0 &&
    Number.isSafeInteger(pageSize) &&
    pageSize > 0 &&
    payload.page === page &&
    payload.pageSize === pageSize &&
    typeof payload.total === "number" &&
    Number.isSafeInteger(payload.total) &&
    payload.total >= 0 &&
    typeof payload.totalPages === "number" &&
    Number.isSafeInteger(payload.totalPages) &&
    payload.totalPages >= 0 &&
    page <= Math.max(1, payload.totalPages) &&
    Array.isArray(payload.data) &&
    payload.data.length <= Math.min(pageSize, payload.total) &&
    payload.data.every(isStockQueryItem)
  );
}

export function parseSavedStockQuery(read: SavedStockQueryRead, now: number) {
  if (!isCurrentStockQueryRead(read, now)) return null;
  try {
    const url = stockQueryPageUrl(read.label);
    if (!url) return null;
    const payload = JSON.parse(read.body);
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    if (!validStockQueryPage(payload, page, pageSize)) return null;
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

function stockQueryPageUrl(label: string) {
  const url = new URL(label, "https://offline.invalid");
  if (url.origin !== "https://offline.invalid" || url.pathname !== API.stockQuery.directory.path || url.hash)
    return null;
  const allowed = new Set(["page", "pageSize", "search", "headerFilters"]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) return null;
  }
  return url;
}

function isCurrentStockQueryRead(read: SavedStockQueryRead, now: number) {
  if (
    (read.page !== "/stock" && read.page !== "/stock-query") ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    (read.variants !== undefined && (!Array.isArray(read.variants) || read.variants.length > 0))
  )
    return false;
  return true;
}
