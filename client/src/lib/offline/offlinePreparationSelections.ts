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
  if (input.basis !== BASIS || input.companyId !== actor.companyId || input.userId !== actor.userId) return null;
  if (!scope || !validDaybook(scope) || !inventory || !validInventory(inventory)) return null;
  if (!validStockItems(stockItems) || !validSalesDetail(salesDetail) || !validCaptures(singleCapture)) return null;
  const { transferHistory, stockInSales, itemMarket } = singleCapture;
  if (![scope, salesDetail, transferHistory, stockInSales, itemMarket].every(withinYear)) return null;
  return {
    basis: BASIS,
    companyId: actor.companyId,
    userId: actor.userId,
    daybook: scope,
    inventory,
    stockItems,
    salesDetail,
    singleCapture,
  };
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

type Capture = OfflinePreparationSelections["singleCapture"];
type DateWindow = { startDate: string; endDate: string };

function withinYear(range: DateWindow | null) {
  return !range || (Date.parse(range.endDate) - Date.parse(range.startDate)) / 86_400_000 <= 366;
}

function validDates(range: DateWindow) {
  return validDate(range.startDate) && validDate(range.endDate) && range.startDate <= range.endDate;
}

function validDaybook(scope: DaybookPreparationSelection) {
  return (
    typeof scope.enabled === "boolean" &&
    validDates(scope) &&
    ["asc", "desc"].includes(scope.sort) &&
    typeof scope.hideHistoricalOtw === "boolean" &&
    [100, 250].includes(scope.pageSize)
  );
}

function validInventory(scope: OfflinePreparationSelections["inventory"]) {
  const id = scope.locationId;
  return (
    typeof scope.enabled === "boolean" &&
    (id === null || (Number.isSafeInteger(id) && id > 0)) &&
    [100, 250].includes(scope.pageSize)
  );
}

function validSearch(search: string) {
  return typeof search === "string" && search.length <= 100 && !search.includes("\0");
}

function validStockItems(scope: OfflinePreparationSelections["stockItems"]) {
  return (
    typeof scope.enabled === "boolean" &&
    validSearch(scope.search) &&
    ["all", "true", "false"].includes(scope.active) &&
    [100, 250].includes(scope.pageSize)
  );
}

function validIds(ids: number[]) {
  return (
    Array.isArray(ids) &&
    ids.length <= 100 &&
    new Set(ids).size === ids.length &&
    [...ids].every((id) => Number.isSafeInteger(id) && id > 0)
  );
}

function validSalesFilter(scope: Omit<OfflinePreparationSelections["salesDetail"], "enabled" | "pageSize">) {
  return validDates(scope) && validIds(scope.locationIds) && validIds(scope.stockGroupIds) && validSearch(scope.search);
}

function validSalesDetail(scope: OfflinePreparationSelections["salesDetail"]) {
  return typeof scope.enabled === "boolean" && validSalesFilter(scope) && [25, 50, 100].includes(scope.pageSize);
}

function validItemMarket(scope: Capture["itemMarket"]) {
  if (scope === null) return true;
  const names = scope.stockGroupNames;
  return (
    validDates(scope) &&
    Array.isArray(names) &&
    names.length <= 100 &&
    new Set(names).size === names.length &&
    names.every((name) => validSearch(name) && name.trim() && name === name.trim() && !name.includes(",")) &&
    validSearch(scope.search)
  );
}

function validGroupedSales(scope: Capture["stockInSales"]) {
  return scope === null || (validSalesFilter(scope) && ["daily", "monthly", "yearly"].includes(scope.grouping));
}

function validSummary(scope: Capture["salesSummary"]) {
  return (
    scope === null ||
    (validGroupedSales(scope) &&
      typeof scope.mergeView === "boolean" &&
      ["all", "positive", "negative"].includes(scope.profitFilter))
  );
}

function validCaptures(singleCapture: Capture) {
  if (invalidBasicCapture(singleCapture) || invalidFinancialDates(singleCapture) || invalidStockScope(singleCapture))
    return false;
  if (!validGroupedSales(singleCapture.stockInSales) || !validItemMarket(singleCapture.itemMarket)) return false;
  return validReportPages(singleCapture);
}

function validReportPages(singleCapture: Capture) {
  return !(
    invalidStockQueryPage(singleCapture.stockQueryPage) ||
    invalidOffloadSearch(singleCapture.offloadSearch) ||
    invalidLocationStockMovements(singleCapture.locationStockMovements) ||
    invalidLedgerMonthly(singleCapture.ledgerMonthly) ||
    invalidLedgerPeriod(singleCapture.ledgerPeriod) ||
    invalidPosDaybook(singleCapture.posDaybook) ||
    invalidSupplierProfit(singleCapture.supplierProfit) ||
    invalidSalesComparison(singleCapture.salesComparison) ||
    !validSummary(singleCapture.salesSummary)
  );
}
