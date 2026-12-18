import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import type { OfflineReadRecipe } from "./offlineBackgroundCatalog";

import {
    BASIS,
    type DaybookPreparationSelection,
    type OfflinePreparationSelections,
    validDate,
    captureWithDefaults,
    invalidStockQueryPage,
    invalidOffloadSearch,
    invalidLocationStockMovements,
    invalidLedgerMonthly,
    invalidLedgerPeriod,
    invalidPosDaybook,
    invalidSupplierProfit,
    invalidSalesComparison,
    invalidBasicCapture,
    invalidFinancialDates,
    invalidStockScope,
} from "./offlineSelectionRules";
export type { DaybookPreparationSelection, OfflinePreparationSelections } from "./offlineSelectionRules";
function key(actor: OfflineReadActor): string {
  return "erp:offline-preparation-selections:" + JSON.stringify([actor.companyId, actor.userId]);
}

export function validatePreparationSelections(
  actor: OfflineReadActor,
  value: unknown
): OfflinePreparationSelections | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Partial<OfflinePreparationSelections>;
  const scope = input.daybook;
  const inventory = input.inventory;
  const stockItems = input.stockItems ?? { enabled: false, search: "", active: "all", pageSize: 100 };
  const salesDetail = input.salesDetail ?? {
    enabled: false,
    startDate: scope?.startDate ?? "",
    endDate: scope?.endDate ?? "",
    locationIds: [],
    stockGroupIds: [],
    search: "",
    pageSize: 100,
  };
  const singleCapture = captureWithDefaults(input);
  if (
    input.basis !== BASIS ||
    input.companyId !== actor.companyId ||
    input.userId !== actor.userId ||
    !scope ||
    typeof scope.enabled !== "boolean" ||
    !validDate(scope.startDate) ||
    !validDate(scope.endDate) ||
    scope.startDate > scope.endDate ||
    !["asc", "desc"].includes(scope.sort) ||
    typeof scope.hideHistoricalOtw !== "boolean" ||
    ![100, 250].includes(scope.pageSize) ||
    !inventory ||
    typeof inventory.enabled !== "boolean" ||
    (inventory.locationId !== null && (!Number.isSafeInteger(inventory.locationId) || inventory.locationId <= 0)) ||
    ![100, 250].includes(inventory.pageSize) ||
    typeof stockItems.enabled !== "boolean" ||
    typeof stockItems.search !== "string" ||
    stockItems.search.length > 100 ||
    stockItems.search.includes("\0") ||
    !["all", "true", "false"].includes(stockItems.active) ||
    ![100, 250].includes(stockItems.pageSize) ||
    typeof salesDetail.enabled !== "boolean" ||
    !validDate(salesDetail.startDate) ||
    !validDate(salesDetail.endDate) ||
    salesDetail.startDate > salesDetail.endDate ||
    !Array.isArray(salesDetail.locationIds) ||
    !Array.isArray(salesDetail.stockGroupIds) ||
    [...salesDetail.locationIds, ...salesDetail.stockGroupIds].some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(salesDetail.locationIds).size !== salesDetail.locationIds.length ||
    new Set(salesDetail.stockGroupIds).size !== salesDetail.stockGroupIds.length ||
    salesDetail.locationIds.length > 100 ||
    salesDetail.stockGroupIds.length > 100 ||
    typeof salesDetail.search !== "string" ||
    salesDetail.search.length > 100 ||
    salesDetail.search.includes("\0") ||
    ![25, 50, 100].includes(salesDetail.pageSize) ||
    invalidBasicCapture(singleCapture) ||
    invalidFinancialDates(singleCapture) ||
    invalidStockScope(singleCapture) ||
    (singleCapture.stockInSales !== null &&
      (!validDate(singleCapture.stockInSales.startDate) ||
        !validDate(singleCapture.stockInSales.endDate) ||
        singleCapture.stockInSales.startDate > singleCapture.stockInSales.endDate ||
        !["daily", "monthly", "yearly"].includes(singleCapture.stockInSales.grouping) ||
        !Array.isArray(singleCapture.stockInSales.locationIds) ||
        !Array.isArray(singleCapture.stockInSales.stockGroupIds) ||
        [...singleCapture.stockInSales.locationIds, ...singleCapture.stockInSales.stockGroupIds].some(
          (id) => !Number.isSafeInteger(id) || id <= 0
        ) ||
        new Set(singleCapture.stockInSales.locationIds).size !== singleCapture.stockInSales.locationIds.length ||
        new Set(singleCapture.stockInSales.stockGroupIds).size !== singleCapture.stockInSales.stockGroupIds.length ||
        singleCapture.stockInSales.locationIds.length > 100 ||
        singleCapture.stockInSales.stockGroupIds.length > 100 ||
        typeof singleCapture.stockInSales.search !== "string" ||
        singleCapture.stockInSales.search.length > 100 ||
        singleCapture.stockInSales.search.includes("\0"))) ||
    (singleCapture.itemMarket !== null &&
      (!validDate(singleCapture.itemMarket.startDate) ||
        !validDate(singleCapture.itemMarket.endDate) ||
        singleCapture.itemMarket.startDate > singleCapture.itemMarket.endDate ||
        !Array.isArray(singleCapture.itemMarket.stockGroupNames) ||
        singleCapture.itemMarket.stockGroupNames.length > 100 ||
        new Set(singleCapture.itemMarket.stockGroupNames).size !== singleCapture.itemMarket.stockGroupNames.length ||
        singleCapture.itemMarket.stockGroupNames.some(
          (name) =>
            typeof name !== "string" ||
            !name.trim() ||
            name !== name.trim() ||
            name.length > 100 ||
            name.includes(",") ||
            name.includes("\0")
        ) ||
        typeof singleCapture.itemMarket.search !== "string" ||
        singleCapture.itemMarket.search.length > 100 ||
        singleCapture.itemMarket.search.includes("\0"))) ||
    invalidStockQueryPage(singleCapture.stockQueryPage) ||
    invalidOffloadSearch(singleCapture.offloadSearch) ||
    invalidLocationStockMovements(singleCapture.locationStockMovements) ||
    invalidLedgerMonthly(singleCapture.ledgerMonthly) ||
    invalidLedgerPeriod(singleCapture.ledgerPeriod) ||
    invalidPosDaybook(singleCapture.posDaybook) ||
    invalidSupplierProfit(singleCapture.supplierProfit) ||
    invalidSalesComparison(singleCapture.salesComparison) ||
    (singleCapture.salesSummary !== null &&
      (!validDate(singleCapture.salesSummary.startDate) ||
        !validDate(singleCapture.salesSummary.endDate) ||
        singleCapture.salesSummary.startDate > singleCapture.salesSummary.endDate ||
        !["daily", "monthly", "yearly"].includes(singleCapture.salesSummary.grouping) ||
        typeof singleCapture.salesSummary.mergeView !== "boolean" ||
        !["all", "positive", "negative"].includes(singleCapture.salesSummary.profitFilter) ||
        typeof singleCapture.salesSummary.search !== "string" ||
        singleCapture.salesSummary.search.length > 100 ||
        singleCapture.salesSummary.search.includes("\0") ||
        !Array.isArray(singleCapture.salesSummary.locationIds) ||
        !Array.isArray(singleCapture.salesSummary.stockGroupIds) ||
        [...singleCapture.salesSummary.locationIds, ...singleCapture.salesSummary.stockGroupIds].some(
          (id) => !Number.isSafeInteger(id) || id <= 0
        ) ||
        new Set(singleCapture.salesSummary.locationIds).size !== singleCapture.salesSummary.locationIds.length ||
        new Set(singleCapture.salesSummary.stockGroupIds).size !== singleCapture.salesSummary.stockGroupIds.length ||
        singleCapture.salesSummary.locationIds.length > 100 ||
        singleCapture.salesSummary.stockGroupIds.length > 100))
  )
    return null;
  const days = (Date.parse(scope.endDate) - Date.parse(scope.startDate)) / 86_400_000;
  const salesDetailDays = (Date.parse(salesDetail.endDate) - Date.parse(salesDetail.startDate)) / 86_400_000;
  const transferDays = singleCapture.transferHistory
    ? (Date.parse(singleCapture.transferHistory.endDate) - Date.parse(singleCapture.transferHistory.startDate)) /
      86_400_000
    : 0;
  const stockInSalesDays = singleCapture.stockInSales
    ? (Date.parse(singleCapture.stockInSales.endDate) - Date.parse(singleCapture.stockInSales.startDate)) / 86_400_000
    : 0;
  const itemMarketDays = singleCapture.itemMarket
    ? (Date.parse(singleCapture.itemMarket.endDate) - Date.parse(singleCapture.itemMarket.startDate)) / 86_400_000
    : 0;
  return days <= 366 &&
    salesDetailDays <= 366 &&
    transferDays <= 366 &&
    stockInSalesDays <= 366 &&
    itemMarketDays <= 366
    ? {
        basis: BASIS,
        companyId: actor.companyId,
        userId: actor.userId,
        daybook: scope,
        inventory,
        stockItems,
        salesDetail,
        singleCapture,
      }
    : null;
}

export function loadOfflinePreparationSelections(actor: OfflineReadActor): OfflinePreparationSelections | null {
  try {
    return validatePreparationSelections(actor, JSON.parse(localStorage.getItem(key(actor)) ?? "null"));
  } catch {
    return null;
  }
}

export function saveOfflinePreparationSelections(
  actor: OfflineReadActor,
  daybook: DaybookPreparationSelection,
  inventory: OfflinePreparationSelections["inventory"] = {
    enabled: false,
    locationId: null as number | null,
    pageSize: 100 as const,
  },
  stockItems: OfflinePreparationSelections["stockItems"] = {
    enabled: false,
    search: "",
    active: "all" as const,
    pageSize: 100 as const,
  },
  salesDetail: OfflinePreparationSelections["salesDetail"] = {
    enabled: false,
    startDate: daybook.startDate,
    endDate: daybook.endDate,
    locationIds: [] as number[],
    stockGroupIds: [] as number[],
    search: "",
    pageSize: 100 as const,
  },
  singleCapture: OfflinePreparationSelections["singleCapture"] = {
    containers: false,
    accounts: false,
    parties: false,
    posCustomers: false,
    priceListLocationId: null as number | null,
    combinedInventory: false,
    netPositionToDate: null as string | null,
    netProfitStartDate: null as string | null,
    netProfitEndDate: null as string | null,
    supplierProfit: null as OfflinePreparationSelections["singleCapture"]["supplierProfit"],
    salesComparison: null as OfflinePreparationSelections["singleCapture"]["salesComparison"],
    salesSummary: null as OfflinePreparationSelections["singleCapture"]["salesSummary"],
    openingStockLocationIds: null as number[] | null,
    transferHistory: null as OfflinePreparationSelections["singleCapture"]["transferHistory"],
    stockInSales: null as OfflinePreparationSelections["singleCapture"]["stockInSales"],
    itemMarket: null as OfflinePreparationSelections["singleCapture"]["itemMarket"],
    stockQueryPage: null as OfflinePreparationSelections["singleCapture"]["stockQueryPage"],
    offloadSearch: null as string | null,
    locationStockMovements: null as OfflinePreparationSelections["singleCapture"]["locationStockMovements"],
    ledgerMonthly: null as OfflinePreparationSelections["singleCapture"]["ledgerMonthly"],
    ledgerPeriod: null as OfflinePreparationSelections["singleCapture"]["ledgerPeriod"],
    posDaybook: null as OfflinePreparationSelections["singleCapture"]["posDaybook"],
  }
): OfflinePreparationSelections {
  const value = validatePreparationSelections(actor, {
    basis: BASIS,
    ...actor,
    daybook,
    inventory,
    stockItems,
    salesDetail,
    singleCapture,
  });
  if (!value) throw new Error("OFFLINE_PREPARATION_SELECTION_INVALID");
  localStorage.setItem(key(actor), JSON.stringify(value));
  return value;
}

/** Planning only. The downloader must not execute this recipe until it can
 * acquire every page under one authoritative dataset revision. */
export function plannedOfflinePreparationRecipes(actor: OfflineReadActor): OfflineReadRecipe[] {
  const selection = loadOfflinePreparationSelections(actor)?.daybook;
  if (!selection?.enabled) return [];
  const query = new URLSearchParams({
    profile: "page",
    page: "1",
    pageSize: String(selection.pageSize),
    startDate: selection.startDate,
    endDate: selection.endDate,
    sort: selection.sort,
    sortOrder: selection.sort,
  });
  if (selection.hideHistoricalOtw) query.set("hideHistoricalOtw", "1");
  query.sort();
  return [{ page: "/daybook", url: `/api/daybook?${query}`, headers: [] }];
}

export function preparationVariantKey(actor: OfflineReadActor, recipe: OfflineReadRecipe): string {
  const headers = [...recipe.headers].sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
  return JSON.stringify([actor.companyId, actor.userId, recipe.page, recipe.url, headers]);
}
