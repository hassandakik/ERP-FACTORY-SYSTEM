import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import type { OfflineReadRecipe } from "./offlineBackgroundCatalog";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";
import {
  invalidDaybook,
  invalidStockItems,
  invalidSalesDetail,
  invalidCapture,
} from "./offlinePreparationSelectionValidation";

const BASIS = "offline-preparation-selections-v1" as const;

export interface DaybookPreparationSelection {
  enabled: boolean;
  startDate: string;
  endDate: string;
  sort: "asc" | "desc";
  hideHistoricalOtw: boolean;
  pageSize: 100 | 250;
}

export interface OfflinePreparationSelections {
  basis: typeof BASIS;
  companyId: number;
  userId: string;
  daybook: DaybookPreparationSelection;
  inventory: { enabled: boolean; locationId: number | null; pageSize: 100 | 250 };
  stockItems: { enabled: boolean; search: string; active: "all" | "true" | "false"; pageSize: 100 | 250 };
  salesDetail: {
    enabled: boolean;
    startDate: string;
    endDate: string;
    locationIds: number[];
    stockGroupIds: number[];
    search: string;
    pageSize: 25 | 50 | 100;
  };
  singleCapture: {
    containers: boolean;
    accounts: boolean;
    parties: boolean;
    posCustomers: boolean;
    priceListLocationId: number | null;
    combinedInventory: boolean;
    netPositionToDate: string | null;
    netProfitStartDate: string | null;
    netProfitEndDate: string | null;
    supplierProfit: {
      supplierId: number;
      groupId: number | null;
      startDate: string;
      endDate: string;
      grouping: "daily" | "monthly" | "yearly";
    } | null;
    salesComparison: { companyCodes: string[]; startDate: string; endDate: string } | null;
    salesSummary: {
      startDate: string;
      endDate: string;
      grouping: "daily" | "monthly" | "yearly";
      mergeView: boolean;
      profitFilter: "all" | "positive" | "negative";
      search: string;
      locationIds: number[];
      stockGroupIds: number[];
    } | null;
    openingStockLocationIds: number[] | null;
    transferHistory: { startDate: string; endDate: string } | null;
    stockInSales: {
      startDate: string;
      endDate: string;
      grouping: "daily" | "monthly" | "yearly";
      locationIds: number[];
      stockGroupIds: number[];
      search: string;
    } | null;
    itemMarket: { startDate: string; endDate: string; stockGroupNames: string[]; search: string } | null;
    stockQueryPage: { page: number; pageSize: 25 | 50 | 100; search: string } | null;
    offloadSearch: string | null;
    locationStockMovements: { locationId: number; stockItemId: number; year: number; month: number } | null;
    ledgerMonthly: { accountId: number; year: number } | null;
    ledgerPeriod: { accountId: number; year: number; month: number } | null;
    posDaybook: { locationId: number; date: string } | null;
  };
}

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
    invalidDaybook(scope) ||
    !inventory ||
    invalidInventorySelection(inventory) ||
    invalidStockItems(stockItems) ||
    invalidSalesDetail(salesDetail) ||
    invalidCapture(singleCapture)
  )
    return null;
  return validPreparationDuration(scope, salesDetail, singleCapture)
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
  if (!value) throw offlineError("OFFLINE_PREPARATION_SELECTION_INVALID");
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
  return [{ page: "/daybook", url: OFFLINE_API.daybookPage(query), headers: [] }];
}

export function preparationVariantKey(actor: OfflineReadActor, recipe: OfflineReadRecipe): string {
  const headers = [...recipe.headers].sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
  return JSON.stringify([actor.companyId, actor.userId, recipe.page, recipe.url, headers]);
}

type SingleCapture = OfflinePreparationSelections["singleCapture"];
function captureWithDefaults(input: Partial<OfflinePreparationSelections>): SingleCapture {
  const legacyDefaults: Partial<OfflinePreparationSelections["singleCapture"]> = {
    salesSummary: null,
    openingStockLocationIds: null,
    transferHistory: null,
    stockInSales: null,
    itemMarket: null,
    stockQueryPage: null,
    offloadSearch: null,
    locationStockMovements: null,
    ledgerMonthly: null,
    ledgerPeriod: null,
    posDaybook: null,
  };
  return input.singleCapture
    ? { ...legacyDefaults, ...input.singleCapture }
    : {
        containers: false,
        accounts: false,
        parties: false,
        posCustomers: false,
        priceListLocationId: null,
        combinedInventory: false,
        netPositionToDate: null,
        netProfitStartDate: null,
        netProfitEndDate: null,
        supplierProfit: null,
        salesComparison: null,
        salesSummary: null,
        openingStockLocationIds: null,
        transferHistory: null,
        stockInSales: null,
        itemMarket: null,
        stockQueryPage: null,
        offloadSearch: null,
        locationStockMovements: null,
        ledgerMonthly: null,
        ledgerPeriod: null,
        posDaybook: null,
      };
}

function validPreparationDuration(
  scope: DaybookPreparationSelection,
  salesDetail: OfflinePreparationSelections["salesDetail"],
  singleCapture: SingleCapture
) {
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
  return (
    days <= 366 && salesDetailDays <= 366 && transferDays <= 366 && stockInSalesDays <= 366 && itemMarketDays <= 366
  );
}

function invalidInventorySelection(inventory: OfflinePreparationSelections["inventory"]) {
  return (
    typeof inventory.enabled !== "boolean" ||
    (inventory.locationId !== null && (!Number.isSafeInteger(inventory.locationId) || inventory.locationId <= 0)) ||
    ![100, 250].includes(inventory.pageSize)
  );
}
