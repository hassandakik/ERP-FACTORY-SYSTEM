/** Mount Stock Entry History with today's bale groups, workers and production targets. */
import React from "react";
import StockEntryHistory from "@/pages/stockentryhistory/StockEntryHistory";
import { groupKey } from "@/pages/stockentryhistory/groupBaleHelpers";
import type { BaleDetail, GroupRow, StockEntryHistoryPage } from "@/pages/stockentryhistory/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const TODAY = new Date().toLocaleDateString("en-CA");

function bale(id: number, weightKg: string, overrides: Partial<BaleDetail> = {}): BaleDetail {
  return {
    id,
    referenceNumber: `REF-${id}`,
    weightKg,
    status: "IN_STOCK",
    finalizedAt: null,
    stockEntryDate: TODAY,
    locationName: "Main",
    workerId: 1,
    workerName: "Alice",
    productName: "Shirts",
    articleCode: "SH-1",
    ...overrides,
  };
}

export const SHIRT_BALES = [bale(101, "25.5"), bale(102, "50")];
export const PANTS_BALES = [
  bale(201, "20", { workerId: null, workerName: null, productName: "Pants", articleCode: null }),
];

export const SHIRTS: GroupRow = {
  stockEntryDate: TODAY,
  erpLocationId: 11,
  locationName: "Main",
  workerId: 1,
  workerName: "Alice",
  productId: 7,
  productName: "Shirts",
  articleCode: "SH-1",
  baleCount: 3,
  totalWeight: "75.5",
  avgWeight: "25.16666",
  firstFinalizedAt: null,
  lastFinalizedAt: null,
  bales: SHIRT_BALES,
};
export const PANTS: GroupRow = {
  ...SHIRTS,
  workerId: null,
  workerName: null,
  productId: 8,
  productName: "Pants",
  articleCode: null,
  baleCount: 1,
  totalWeight: "20",
  avgWeight: "20",
  bales: PANTS_BALES,
};
export const SHIRTS_KEY = groupKey(SHIRTS);

export const WORKERS = [
  { id: 1, fullName: "Alice", active: true },
  { id: 2, fullName: "Bob", active: true },
];

export function historyPage(items: GroupRow[], extra: Partial<StockEntryHistoryPage> = {}): StockEntryHistoryPage {
  return {
    items,
    total: items.length,
    totalBales: items.reduce((sum, item) => sum + item.baleCount, 0),
    totalWeight: items.reduce((sum, item) => sum + Number(item.totalWeight), 0),
    page: 1,
    limit: 250,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
    ...extra,
  };
}

/** Lite (condensed) pages omit the bales; a scoped group request returns that group's bales. */
export function historyRoute(groups: GroupRow[]) {
  return ({ query }: { query: URLSearchParams }) => {
    if (query.get("scopeDate") === "1") {
      const match = groups.filter(
        (group) =>
          String(group.workerId ?? "null") === query.get("workerId") &&
          String(group.productId ?? "null") === query.get("productId")
      );
      return historyPage(match);
    }
    const lite = query.get("lite") === "1";
    return historyPage(lite ? groups.map((group) => ({ ...group, bales: [] })) : groups);
  };
}

export function openStockEntryHistory(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<StockEntryHistory />, {
    route: "/factory/stock-entry",
    ...options,
    api: (api) => {
      api.get("/api/factory/bales/stock-entry-history", historyRoute([SHIRTS, PANTS]));
      api.get("/api/factory/workers", WORKERS);
      api.get("/api/factory/staff-tracking", {
        page: "production",
        periodType: "daily",
        periodStart: TODAY,
        periodEnd: TODAY,
        finalized: false,
        rows: [
          { personType: "worker", personId: 1, name: "Alice", targetBales: 5, producedBales: 3, active: true },
          { personType: "worker", personId: 2, name: "Bob", targetBales: 4, producedBales: 0, active: true },
          { personType: "worker", personId: 3, name: "Cara", targetBales: null, producedBales: 2, active: true },
        ],
      });
      options.api?.(api);
    },
  });
}
