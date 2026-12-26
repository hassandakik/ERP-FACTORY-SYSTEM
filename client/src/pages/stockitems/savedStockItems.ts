import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { stockItemsText } from "@/i18n/catalog/stock-items";

export interface SavedStockItem {
  id: number;
  code: string;
  name: string;
  uom: string;
  active: boolean;
}

export function isOfflineStockItemsRoute(path: string, search: string): boolean {
  return path === "/stock" && new URLSearchParams(search).get("tab") === "items";
}

function projectItem(value: unknown): SavedStockItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<SavedStockItem>;
  if (
    !Number.isSafeInteger(item.id) ||
    (item.id ?? 0) <= 0 ||
    typeof item.code !== "string" ||
    typeof item.name !== "string" ||
    typeof item.uom !== "string" ||
    typeof item.active !== "boolean"
  )
    return null;
  return { id: item.id as number, code: item.code, name: item.name, uom: item.uom, active: item.active };
}

function validStockItemsPage(
  payload: Record<string, unknown>,
  page: number,
  pageSize: number,
  search: string,
  active: string
): boolean {
  return (
    Number.isSafeInteger(page) &&
    page > 0 &&
    [100, 250].includes(pageSize) &&
    search.length <= 100 &&
    ["all", "true", "false"].includes(active) &&
    payload.page === page &&
    payload.pageSize === pageSize &&
    typeof payload.total === "number" &&
    Number.isSafeInteger(payload.total) &&
    payload.total >= 0 &&
    payload.totalPages === Math.ceil(payload.total / pageSize) &&
    page <= Math.max(1, Number(payload.totalPages)) &&
    Array.isArray(payload.data) &&
    payload.data.length <= Math.min(pageSize, payload.total)
  );
}

function savedStockItemsRevision(value: unknown): string | null {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

export function parseSavedStockItems(read: SavedStockQueryRead, now: number) {
  if (!isCurrentStockItemsRead(read, now)) return null;
  try {
    const url = stockItemsPageUrl(read.label);
    if (!url) return null;
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    const payload = JSON.parse(read.body);
    const search = url.searchParams.get("search") ?? "";
    const active = url.searchParams.get("active") ?? "all";
    if (!validStockItemsPage(payload, page, pageSize, search, active)) return null;
    const items = payload.data.map(projectItem);
    if (items.some((item: SavedStockItem | null) => item === null)) return null;
    return {
      page,
      pageSize,
      total: payload.total as number,
      totalPages: payload.totalPages as number,
      revision: savedStockItemsRevision(payload.revision),
      search,
      active,
      scopeKey: JSON.stringify({ pageSize, search, active }),
      scopeLabel: stockItemsScopeLabel(search, active),
      items: items as SavedStockItem[],
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

function stockItemsPageUrl(label: string) {
  const url = new URL(label, "https://offline.invalid");
  if (url.origin !== "https://offline.invalid" || url.pathname !== API.stockItems.list.path || url.hash) return null;
  for (const key of url.searchParams.keys()) {
    if (!["page", "pageSize", "search", "active"].includes(key) || url.searchParams.getAll(key).length !== 1)
      return null;
  }
  return url;
}

function isCurrentStockItemsRead(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/stock" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length !== 0
  )
    return false;
  return true;
}

function stockItemsScopeLabel(search: string, active: string) {
  return `${search ? `Search “${search}”` : stockItemsText("stock-items.allItems")} · ${active === "all" ? "all statuses" : active === "true" ? "active" : "inactive"}`;
}
