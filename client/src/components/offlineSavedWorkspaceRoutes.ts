// Extracted from ./OfflineSavedWorkspace.tsx
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import { parseOfflineLocationStockMovementRoute } from "@/pages/OfflineLocationStockMovements";
import { parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { parseOfflineOpeningStockDetailRoute } from "@/pages/OfflineOpeningStock";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";

const STOCK_IN_SALES_KEYS = ["startDate", "endDate", "grouping", "locationIds", "stockGroupIds", "search"];

/** Which dedicated read-only page, if any, the current ERP URL opens in the saved workspace. */
export function resolveOfflineSavedRoute(path: string, queryString: string) {
  const params = new URLSearchParams(queryString);
  const posDaybook = path === "/pos-daybook";
  const route = {
    stockQuery: isOfflineStockQueryRoute(path, queryString),
    stockItems: isOfflineStockItemsRoute(path, queryString),
    offloadSearch: path === "/offload-item-search" || (path === "/stock" && params.get("tab") === "offload"),
    daybook: path === "/daybook" && !queryString,
    containers: isOfflineContainersRoute(path, queryString),
    locationDirectory: isOfflineLocationDirectoryRoute(path, queryString),
    accountsUnavailable: path === "/accounts",
    partiesUnavailable: path === "/parties",
    vouchersUnavailable: path === "/vouchers",
    closingStock: path === "/closing-stock-summary",
    closingStockDetail: parseOfflineClosingStockDetailRoute(path, queryString),
    locationSummary: path === "/location-summary",
    combinedInventory: path === "/inventory" && params.get("tab") === "on-the-way" && params.get("view") === "combined",
    netPosition: path === "/net-position-details",
    netProfit: path === "/net-profit-report" || path === "/analytics",
    supplierProfit: path === "/supplier-profit-reconciliation",
    locationMovements: parseOfflineLocationStockMovementRoute(path, queryString),
    ledgerMonthly: parseOfflineLedgerMonthlyRoute(path, queryString),
    salesSummary: path === "/sales-report" && !queryString,
    salesDetail: path === "/sales-report/detail",
    ledgerPeriod: parseOfflineLedgerPeriodRoute(path, queryString),
    posCustomers: path === "/pos-customers" && !queryString,
    posDaybook,
    posPriceList: (path === "/pos-price-list" || path === "/price-list") && !queryString,
    stockInSales:
      path === "/stock-in-sales-report" && [...params.keys()].every((key) => STOCK_IN_SALES_KEYS.includes(key)),
    itemMarket: path === "/item-market-analysis",
    transferHistory: path === "/sales-tools" && params.get("tab") === "transfers",
    posDaybookDate: posDaybook ? params.get("date") : null,
    openingStock: path === "/opening-stock" && !queryString,
    openingStockDetail: parseOfflineOpeningStockDetailRoute(path, queryString),
    salesComparison: path === "/sales-report/comparison",
  };
  /** Dedicated pages that show the offline page navigation. */
  const navigable = Boolean(
    route.stockQuery ||
    route.stockItems ||
    route.offloadSearch ||
    route.daybook ||
    route.containers ||
    route.locationDirectory ||
    route.accountsUnavailable ||
    route.partiesUnavailable ||
    route.vouchersUnavailable ||
    route.closingStock ||
    route.closingStockDetail ||
    route.locationSummary ||
    route.combinedInventory ||
    route.netPosition ||
    route.locationMovements ||
    route.ledgerMonthly ||
    route.salesSummary ||
    route.ledgerPeriod ||
    route.posCustomers ||
    route.posDaybook ||
    route.posPriceList ||
    route.stockInSales ||
    route.itemMarket ||
    route.transferHistory ||
    route.openingStock ||
    route.openingStockDetail ||
    route.salesComparison
  );
  /** Dedicated pages that never fall back to the raw saved-record viewer. */
  const dedicated = navigable || route.netProfit || route.supplierProfit;
  return { ...route, navigable, dedicated };
}

export type OfflineSavedRoute = ReturnType<typeof resolveOfflineSavedRoute>;
