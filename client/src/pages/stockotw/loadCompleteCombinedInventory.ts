import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { InventoryRow } from "./CombinedInventoryTypes";
import { API } from "@/lib/api/endpoints";
import { apiGet, apiGetFresh } from "@/lib/api/request";
import { stockotwText } from "@/i18n/catalog/stockotw";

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
  loadPage: (page: number, pageSize: number, signal: AbortSignal) => Promise<unknown> = (page, pageSize, signal) =>
    apiGetFresh(API.inventory.root.path, stockotwText("stockotw.inventoryPageFailed", { page }), {
      query: { page, pageSize },
      signal,
    })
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
    const payload = (await loadPage(page, pageSize, signal)) as Partial<CompleteInventoryPage>;
    signal.throwIfAborted();
    assertCompanyReadSnapshot(snapshot);
    if (!isValidInventoryPage(payload, page, pageSize)) {
      throw new Error(stockotwText("stockotw.inventoryPageIsIncomplete"));
    }
    if (total === undefined) {
      total = payload.total;
      pageCount = Math.max(1, payload.totalPages);
    } else if (total !== payload.total) {
      throw new Error(stockotwText("stockotw.inventoryChangedDuringLoading"));
    }
    for (const row of payload.data) {
      const id =
        row && typeof row === "object" ? (row as InventoryRow & { inventoryId?: number }).inventoryId : undefined;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || ids.has(id)) {
        throw new Error(stockotwText("stockotw.inventoryReturnedAnInvalid"));
      }
      ids.add(id);
      rows.push(row);
    }
  }
  if (total === undefined || rows.length !== total)
    throw new Error(stockotwText("stockotw.inventoryIsIncompleteRefresh"));
  return { data: rows, total, page: 1, pageSize: rows.length, totalPages: 1 };
}

const PREVIEW_SIZE = 100;

function isValidInventoryPage(
  payload: Partial<CompleteInventoryPage>,
  page: number,
  pageSize: number
): payload is CompleteInventoryPage {
  return !(
    !payload ||
    !Array.isArray(payload.data) ||
    typeof payload.total !== "number" ||
    !Number.isSafeInteger(payload.total) ||
    payload.total < 0 ||
    payload.page !== page ||
    payload.pageSize !== pageSize ||
    payload.totalPages !== Math.ceil(payload.total / pageSize) ||
    payload.totalPages > 10000 ||
    payload.data.length !== Math.min(pageSize, Math.max(0, payload.total - (page - 1) * pageSize))
  );
}

/** True when `payload` is exactly the first preview page: consistent counts and unique positive inventory ids. */
function isCompletePreviewPage(payload: Partial<CompleteInventoryPage> | null | undefined): boolean {
  if (!payload || !Array.isArray(payload.data) || !Number.isSafeInteger(payload.total)) return false;
  const total = payload.total as number;
  if (total < 0 || payload.page !== 1 || payload.pageSize !== PREVIEW_SIZE) return false;
  if (payload.totalPages !== Math.ceil(total / PREVIEW_SIZE)) return false;
  if (payload.data.length !== Math.min(total, PREVIEW_SIZE)) return false;
  const ids = payload.data.map((row) => (row as (InventoryRow & { inventoryId?: number }) | null)?.inventoryId);
  return ids.every((id) => Number.isSafeInteger(id) && Number(id) > 0) && new Set(ids).size === ids.length;
}

/** The first page of combined inventory, shown before the complete set is requested. */
export async function loadCombinedInventoryPreview(signal: AbortSignal): Promise<CompleteInventoryPage> {
  const snapshot = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(snapshot);
  const payload = await apiGet<Partial<CompleteInventoryPage> | null>(API.inventory.root.path, {
    query: { page: 1, pageSize: PREVIEW_SIZE },
    signal,
    cache: "no-store",
  });
  assertCompanyReadSnapshot(snapshot);
  if (!isCompletePreviewPage(payload)) {
    throw new Error(stockotwText("stockotw.inventoryPreviewIsIncomplete"));
  }
  return payload as CompleteInventoryPage;
}
