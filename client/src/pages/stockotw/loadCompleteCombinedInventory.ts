import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { InventoryRow } from "./CombinedInventoryTypes";

export interface CompleteInventoryPage {
  data: InventoryRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Load every page; reject missing, duplicate or changing rows rather than expose partial facets. */
export async function loadCompleteCombinedInventory(
  signal: AbortSignal,
  loadPage: (page: number, pageSize: number, signal: AbortSignal) => Promise<unknown> = async (page, pageSize, signal) => {
    const response = await fetch(`/api/inventory?page=${page}&pageSize=${pageSize}`, { credentials: "include", cache: "no-store", signal });
    if (!response.ok) throw new Error(`Inventory page ${page} failed`);
    return response.json();
  }
): Promise<CompleteInventoryPage> {
  const snapshot = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(snapshot);
  const pageSize = 250;
  const rows: InventoryRow[] = [];
  const ids = new Set<number>();
  let total: number | undefined;
  let pageCount = 1;
  for (let page = 1; page <= pageCount; page++) {
    signal.throwIfAborted();
    assertCompanyReadSnapshot(snapshot);
    const payload = await loadPage(page, pageSize, signal) as Partial<CompleteInventoryPage>;
    signal.throwIfAborted();
    assertCompanyReadSnapshot(snapshot);
    if (!payload || !Array.isArray(payload.data) || typeof payload.total !== "number" ||
        !Number.isSafeInteger(payload.total) || payload.total < 0 ||
        payload.page !== page || payload.pageSize !== pageSize ||
        payload.totalPages !== Math.ceil(payload.total / pageSize) ||
        payload.totalPages > 10_000 ||
        payload.data.length !== Math.min(pageSize, Math.max(0, payload.total - (page - 1) * pageSize))) {
      throw new Error("Inventory page is incomplete or inconsistent; refresh and retry.");
    }
    if (total === undefined) {
      total = payload.total;
      pageCount = Math.max(1, payload.totalPages);
    } else if (total !== payload.total) {
      throw new Error("Inventory changed during loading; refresh and retry.");
    }
    for (const row of payload.data) {
      const id = row && typeof row === "object"
        ? (row as InventoryRow & { inventoryId?: number }).inventoryId
        : undefined;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || ids.has(id)) {
        throw new Error("Inventory returned an invalid or repeated row; refresh and retry.");
      }
      ids.add(id);
      rows.push(row);
    }
  }
  if (total === undefined || rows.length !== total) throw new Error("Inventory is incomplete; refresh and retry.");
  return { data: rows, total, page: 1, pageSize: rows.length, totalPages: 1 };
}
