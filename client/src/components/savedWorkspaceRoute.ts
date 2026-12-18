import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import { parseOfflineLocationStockMovementRoute } from "@/pages/OfflineLocationStockMovements";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import { parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { parseOfflineOpeningStockDetailRoute } from "@/pages/OfflineOpeningStock";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";
export function savedRoute(path: string, queryString: string) {
  const { stockInSales, transferHistory, posDaybookDate, openingStock } = savedReportFilters(
    path,
    queryString,
    path === "/pos-daybook"
  );
  const stockQuery = isOfflineStockQueryRoute(path, queryString);
  const stockItems = isOfflineStockItemsRoute(path, queryString);
  const offloadSearch = isOffloadRoute(path, queryString);
  const daybook = path === "/daybook" && !queryString;
  const containers = isOfflineContainersRoute(path, queryString);
  const locationDirectory = isOfflineLocationDirectoryRoute(path, queryString);
  const accountsUnavailable = path === "/accounts";
  const partiesUnavailable = path === "/parties";
  const vouchersUnavailable = path === "/vouchers";
  const closingStock = path === "/closing-stock-summary";
  const closingStockDetail = parseOfflineClosingStockDetailRoute(path, queryString);
  const locationSummary = path === "/location-summary";
  const combinedInventory =
    path === "/inventory" &&
    new URLSearchParams(queryString).get("tab") === "on-the-way" &&
    new URLSearchParams(queryString).get("view") === "combined";
  const netPosition = path === "/net-position-details";
  const netProfit = path === "/net-profit-report" || path === "/analytics";
  const supplierProfit = path === "/supplier-profit-reconciliation";
  const locationMovements = parseOfflineLocationStockMovementRoute(path, queryString);
  const ledgerMonthly = parseOfflineLedgerMonthlyRoute(path, queryString);
  const salesSummary = path === "/sales-report" && !queryString;
  const salesDetail = path === "/sales-report/detail";
  const ledgerPeriod = parseOfflineLedgerPeriodRoute(path, queryString);
  const posCustomers = path === "/pos-customers" && !queryString;
  const posDaybook = path === "/pos-daybook";
  const posPriceList = (path === "/pos-price-list" || path === "/price-list") && !queryString;
  const itemMarket = path === "/item-market-analysis";
  const openingStockDetail = parseOfflineOpeningStockDetailRoute(path, queryString);
  const salesComparison = path === "/sales-report/comparison";
  return {
    queryString,
    stockQuery,
    stockItems,
    offloadSearch,
    daybook,
    containers,
    locationDirectory,
    accountsUnavailable,
    partiesUnavailable,
    vouchersUnavailable,
    closingStock,
    closingStockDetail,
    locationSummary,
    combinedInventory,
    netPosition,
    netProfit,
    supplierProfit,
    locationMovements,
    ledgerMonthly,
    salesSummary,
    salesDetail,
    ledgerPeriod,
    posCustomers,
    posDaybook,
    posPriceList,
    stockInSales,
    itemMarket,
    transferHistory,
    posDaybookDate,
    openingStock,
    openingStockDetail,
    salesComparison,
  };
}

function savedReportFilters(path: string, queryString: string, posDaybook: boolean) {
  const stockInSalesParams = new URLSearchParams(queryString);
  const stockInSales =
    path === "/stock-in-sales-report" &&
    [...stockInSalesParams.keys()].every((key) =>
      ["startDate", "endDate", "grouping", "locationIds", "stockGroupIds", "search"].includes(key)
    );
  const transferHistory = path === "/sales-tools" && new URLSearchParams(queryString).get("tab") === "transfers";
  const posDaybookDate = posDaybook ? new URLSearchParams(queryString).get("date") : null;
  const openingStock = path === "/opening-stock" && !queryString;
  return { stockInSales, transferHistory, posDaybookDate, openingStock };
}

function isOffloadRoute(path: string, queryString: string) {
  return (
    path === "/offload-item-search" || (path === "/stock" && new URLSearchParams(queryString).get("tab") === "offload")
  );
}
