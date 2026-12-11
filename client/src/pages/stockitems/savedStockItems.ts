import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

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

export function parseSavedStockItems(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/stock" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length !== 0
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (url.origin !== "https://offline.invalid" || url.pathname !== "/api/stock-items" || url.hash) return null;
    for (const key of url.searchParams.keys()) {
      if (!["page", "pageSize"].includes(key) || url.searchParams.getAll(key).length !== 1) return null;
    }
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    const payload = JSON.parse(read.body);
    if (
      !Number.isSafeInteger(page) ||
      page <= 0 ||
      pageSize !== 100 ||
      payload.page !== page ||
      payload.pageSize !== pageSize ||
      !Number.isSafeInteger(payload.total) ||
      payload.total < 0 ||
      payload.totalPages !== Math.ceil(payload.total / pageSize) ||
      page > Math.max(1, payload.totalPages) ||
      !Array.isArray(payload.data) ||
      payload.data.length > Math.min(pageSize, payload.total)
    )
      return null;
    const items = payload.data.map(projectItem);
    if (items.some((item: SavedStockItem | null) => item === null)) return null;
    return {
      page,
      pageSize,
      total: payload.total as number,
      totalPages: payload.totalPages as number,
      items: items as SavedStockItem[],
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}
