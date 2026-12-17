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

/** Stock, inventory and directory pages. */
function stockRoutes(path: string, queryString: string, params: URLSearchParams) {
  return {
    stockQuery: isOfflineStockQueryRoute(path, queryString),
    stockItems: isOfflineStockItemsRoute(path, queryString),
    offloadSearch: path === "/offload-item-search" || (path === "/stock" && params.get("tab") === "offload"),
    daybook: path === "/daybook" && !queryString,
    containers: isOfflineContainersRoute(path, queryString),
    locationDirectory: isOfflineLocationDirectoryRoute(path, queryString),
    accountsUnavailable: path === "/accounts",
    partiesUnavailable: path === "/parties",
    vouchersUnavailable: path === "/vouchers",
  };
}

/** Closing stock, location and profit report pages. */
function reportRoutes(path: string, queryString: string, params: URLSearchParams) {
  return {
    closingStock: path === "/closing-stock-summary",
    closingStockDetail: parseOfflineClosingStockDetailRoute(path, queryString),
    locationSummary: path === "/location-summary",
    combinedInventory: path === "/inventory" && params.get("tab") === "on-the-way" && params.get("view") === "combined",
    netPosition: path === "/net-position-details",
    netProfit: path === "/net-profit-report" || path === "/analytics",
    supplierProfit: path === "/supplier-profit-reconciliation",
    locationMovements: parseOfflineLocationStockMovementRoute(path, queryString),
    ledgerMonthly: parseOfflineLedgerMonthlyRoute(path, queryString),
  };
}

/** Sales, ledger-period and POS pages. */
function salesRoutes(path: string, queryString: string, params: URLSearchParams) {
  const posDaybook = path === "/pos-daybook";
  return {
    salesSummary: path === "/sales-report" && !queryString,
    salesDetail: path === "/sales-report/detail",
    ledgerPeriod: parseOfflineLedgerPeriodRoute(path, queryString),
    posCustomers: path === "/pos-customers" && !queryString,
    posDaybook,
    posPriceList: (path === "/pos-price-list" || path === "/price-list") && !queryString,
    posDaybookDate: posDaybook ? params.get("date") : null,
  };
}

/** Stock-in-sales, market, transfer, opening-stock and comparison pages. */
function analysisRoutes(path: string, queryString: string, params: URLSearchParams) {
  return {
    stockInSales:
      path === "/stock-in-sales-report" && [...params.keys()].every((key) => STOCK_IN_SALES_KEYS.includes(key)),
    itemMarket: path === "/item-market-analysis",
    transferHistory: path === "/sales-tools" && params.get("tab") === "transfers",
    openingStock: path === "/opening-stock" && !queryString,
    openingStockDetail: parseOfflineOpeningStockDetailRoute(path, queryString),
    salesComparison: path === "/sales-report/comparison",
  };
}

/** Dedicated pages that show the offline page navigation. */
const NAVIGABLE_ROUTES = [
  "stockQuery",
  "stockItems",
  "offloadSearch",
  "daybook",
  "containers",
  "locationDirectory",
  "accountsUnavailable",
  "partiesUnavailable",
  "vouchersUnavailable",
  "closingStock",
  "closingStockDetail",
  "locationSummary",
  "combinedInventory",
  "netPosition",
  "locationMovements",
  "ledgerMonthly",
  "salesSummary",
  "ledgerPeriod",
  "posCustomers",
  "posDaybook",
  "posPriceList",
  "stockInSales",
  "itemMarket",
  "transferHistory",
  "openingStock",
  "openingStockDetail",
  "salesComparison",
] as const;

/** Which dedicated read-only page, if any, the current ERP URL opens in the saved workspace. */
export function resolveOfflineSavedRoute(path: string, queryString: string) {
  const params = new URLSearchParams(queryString);
  const route = {
    ...stockRoutes(path, queryString, params),
    ...reportRoutes(path, queryString, params),
    ...salesRoutes(path, queryString, params),
    ...analysisRoutes(path, queryString, params),
  };
  const navigable = NAVIGABLE_ROUTES.some((key) => Boolean(route[key]));
  /** Dedicated pages that never fall back to the raw saved-record viewer. */
  const dedicated = navigable || route.netProfit || route.supplierProfit;
  return { ...route, navigable, dedicated };
}

export type OfflineSavedRoute = ReturnType<typeof resolveOfflineSavedRoute>;
