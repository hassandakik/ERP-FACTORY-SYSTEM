/** Opens Stock Entry History with the paged groups its route returns (factoryStockEntryHistoryPaginationRoutes.ts). */
import { screen } from "@testing-library/react";
import StockEntryHistory from "@/pages/stockentryhistory/StockEntryHistory";
import type { BaleDetail, GroupRow, StockEntryHistoryPage } from "@/pages/stockentryhistory/types";
import type { FakeRequest } from "../fakeApi";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const HISTORY = "/api/factory/bales/stock-entry-history";
export const BULK_DATE = "/api/factory/bales/bulk-date";
export const BULK_ASSIGN = "/api/factory/bales/bulk-assign-worker";

export function historyGroup(fields: Partial<GroupRow> = {}): GroupRow {
  return {
    stockEntryDate: "2026-06-15",
    erpLocationId: 3,
    locationName: "Press hall",
    workerId: 1,
    workerName: "Alice",
    productId: 7,
    productName: "Shirts",
    articleCode: "SH-1",
    baleCount: 2,
    totalWeight: "50.500",
    avgWeight: "25.250",
    firstFinalizedAt: null,
    lastFinalizedAt: null,
    bales: [],
    ...fields,
  };
}

export function historyBale(fields: Partial<BaleDetail> & { id: number }): BaleDetail {
  return {
    referenceNumber: `REF-${fields.id}`,
    weightKg: "25.250",
    status: "IN_STOCK",
    finalizedAt: "2026-06-15T09:30:00+00:00",
    stockEntryDate: "2026-06-15",
    locationName: "Press hall",
    workerId: 1,
    workerName: "Alice",
    productName: "Shirts",
    articleCode: "SH-1",
    ...fields,
  };
}

export function historyPage(items: GroupRow[], fields: Partial<StockEntryHistoryPage> = {}): StockEntryHistoryPage {
  return {
    items,
    total: items.length,
    totalBales: items.reduce((sum, group) => sum + group.baleCount, 0),
    totalWeight: items.reduce((sum, group) => sum + Number(group.totalWeight), 0),
    page: 1,
    limit: 100,
    totalPages: items.length === 0 ? 0 : 1,
    hasNextPage: false,
    hasPreviousPage: false,
    ...fields,
  };
}

const pickerWorkers = [
  { id: 1, fullName: "Alice", active: true },
  { id: 2, fullName: "Bob", active: true },
  { id: 3, fullName: "Carol", active: false },
];

/** `read` answers the list; an expanded group's bales come from the same route with `scopeDate`. */
export function renderHistory(
  read: (request: FakeRequest) => ReturnType<typeof historyPage> | object,
  options: RenderPageOptions & { onActiveDateChange?: (date: string | null) => void } = {}
) {
  return renderPage(<StockEntryHistory onActiveDateChange={options.onActiveDateChange} />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(HISTORY, read);
      api.get("/api/factory/workers", pickerWorkers);
      api.get("/api/factory/staff-tracking", {
        page: "production",
        periodType: "daily",
        periodStart: "2026-06-15",
        periodEnd: "2026-06-15",
        rows: [],
      });
      api.patch(BULK_DATE, ({ body }) => ({ updated: (body as { ids: number[] }).ids.length }));
      api.patch(BULK_ASSIGN, ({ body }) => ({ updated: (body as { baleIds: number[] }).baleIds.length }));
      options.api?.(api);
    },
  });
}

export async function expandWorker(page: ReturnType<typeof renderHistory>, key: string) {
  await page.user.click(await screen.findByTestId(`row-worker-${key}`));
}

export const isGroupRead = (request: FakeRequest) => request.query.get("scopeDate") === "1";
export const listQueries = (page: ReturnType<typeof renderHistory>) =>
  page.api.callsTo("GET", HISTORY).filter((call) => !isGroupRead(call));
