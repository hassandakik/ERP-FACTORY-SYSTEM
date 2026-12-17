import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import type { OfflineReadRecipe } from "./offlineBackgroundCatalog";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

const BASIS = "offline-preparation-selections-v1" as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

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

type SingleCaptureSelection = OfflinePreparationSelections["singleCapture"];
/** Selections added after the first release. Records saved earlier lack them and load as unselected (null). */
type LaterSingleCaptureKey =
  | "salesSummary"
  | "openingStockLocationIds"
  | "transferHistory"
  | "stockInSales"
  | "itemMarket"
  | "stockQueryPage"
  | "offloadSearch"
  | "locationStockMovements"
  | "ledgerMonthly"
  | "ledgerPeriod"
  | "posDaybook";
type StoredSingleCapture = Omit<SingleCaptureSelection, LaterSingleCaptureKey> &
  Partial<Pick<SingleCaptureSelection, LaterSingleCaptureKey>>;
type StoredPreparationSelections = Omit<OfflinePreparationSelections, "singleCapture"> & {
  singleCapture?: StoredSingleCapture;
};

function key(actor: OfflineReadActor): string {
  return "erp:offline-preparation-selections:" + JSON.stringify([actor.companyId, actor.userId]);
}

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePreparationSelections(
  actor: OfflineReadActor,
  value: unknown
): OfflinePreparationSelections | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Partial<StoredPreparationSelections>;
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
  const singleCapture = input.singleCapture
    ? {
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
        ...input.singleCapture,
      }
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
    typeof singleCapture.containers !== "boolean" ||
    typeof singleCapture.accounts !== "boolean" ||
    typeof singleCapture.parties !== "boolean" ||
    typeof singleCapture.posCustomers !== "boolean" ||
    typeof singleCapture.combinedInventory !== "boolean" ||
    (singleCapture.priceListLocationId !== null &&
      (!Number.isSafeInteger(singleCapture.priceListLocationId) || singleCapture.priceListLocationId <= 0)) ||
    (singleCapture.netPositionToDate !== null && !validDate(singleCapture.netPositionToDate)) ||
    (singleCapture.netProfitStartDate !== null && !validDate(singleCapture.netProfitStartDate)) ||
    (singleCapture.netProfitEndDate !== null && !validDate(singleCapture.netProfitEndDate)) ||
    (singleCapture.netProfitStartDate === null) !== (singleCapture.netProfitEndDate === null) ||
    (singleCapture.netProfitStartDate !== null &&
      singleCapture.netProfitEndDate !== null &&
      singleCapture.netProfitStartDate > singleCapture.netProfitEndDate) ||
    (singleCapture.openingStockLocationIds !== null &&
      (!Array.isArray(singleCapture.openingStockLocationIds) ||
        singleCapture.openingStockLocationIds.length > 100 ||
        singleCapture.openingStockLocationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(singleCapture.openingStockLocationIds).size !== singleCapture.openingStockLocationIds.length)) ||
    (singleCapture.transferHistory !== null &&
      (!validDate(singleCapture.transferHistory.startDate) ||
        !validDate(singleCapture.transferHistory.endDate) ||
        singleCapture.transferHistory.startDate > singleCapture.transferHistory.endDate)) ||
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
    (singleCapture.stockQueryPage !== null &&
      (!Number.isSafeInteger(singleCapture.stockQueryPage.page) ||
        singleCapture.stockQueryPage.page <= 0 ||
        ![25, 50, 100].includes(singleCapture.stockQueryPage.pageSize) ||
        typeof singleCapture.stockQueryPage.search !== "string" ||
        singleCapture.stockQueryPage.search.length > 100 ||
        singleCapture.stockQueryPage.search.includes("\0"))) ||
    (singleCapture.offloadSearch !== null &&
      (typeof singleCapture.offloadSearch !== "string" ||
        singleCapture.offloadSearch.trim() !== singleCapture.offloadSearch ||
        singleCapture.offloadSearch.length < 2 ||
        singleCapture.offloadSearch.length > 100 ||
        singleCapture.offloadSearch.includes("\0"))) ||
    (singleCapture.locationStockMovements !== null &&
      (!Number.isSafeInteger(singleCapture.locationStockMovements.locationId) ||
        singleCapture.locationStockMovements.locationId <= 0 ||
        !Number.isSafeInteger(singleCapture.locationStockMovements.stockItemId) ||
        singleCapture.locationStockMovements.stockItemId <= 0 ||
        !Number.isSafeInteger(singleCapture.locationStockMovements.year) ||
        singleCapture.locationStockMovements.year < 2000 ||
        singleCapture.locationStockMovements.year > 2100 ||
        !Number.isSafeInteger(singleCapture.locationStockMovements.month) ||
        singleCapture.locationStockMovements.month < 1 ||
        singleCapture.locationStockMovements.month > 12)) ||
    (singleCapture.ledgerMonthly !== null &&
      (!Number.isSafeInteger(singleCapture.ledgerMonthly.accountId) ||
        singleCapture.ledgerMonthly.accountId <= 0 ||
        !Number.isSafeInteger(singleCapture.ledgerMonthly.year) ||
        singleCapture.ledgerMonthly.year < 2000 ||
        singleCapture.ledgerMonthly.year > 2100)) ||
    (singleCapture.ledgerPeriod !== null &&
      (!Number.isSafeInteger(singleCapture.ledgerPeriod.accountId) ||
        singleCapture.ledgerPeriod.accountId <= 0 ||
        !Number.isSafeInteger(singleCapture.ledgerPeriod.year) ||
        singleCapture.ledgerPeriod.year < 2000 ||
        singleCapture.ledgerPeriod.year > 2100 ||
        !Number.isSafeInteger(singleCapture.ledgerPeriod.month) ||
        singleCapture.ledgerPeriod.month < 1 ||
        singleCapture.ledgerPeriod.month > 12)) ||
    (singleCapture.posDaybook !== null &&
      (!Number.isSafeInteger(singleCapture.posDaybook.locationId) ||
        singleCapture.posDaybook.locationId <= 0 ||
        !validDate(singleCapture.posDaybook.date))) ||
    (singleCapture.supplierProfit !== null &&
      (!Number.isSafeInteger(singleCapture.supplierProfit.supplierId) ||
        singleCapture.supplierProfit.supplierId <= 0 ||
        (singleCapture.supplierProfit.groupId !== null &&
          (!Number.isSafeInteger(singleCapture.supplierProfit.groupId) || singleCapture.supplierProfit.groupId <= 0)) ||
        !validDate(singleCapture.supplierProfit.startDate) ||
        !validDate(singleCapture.supplierProfit.endDate) ||
        singleCapture.supplierProfit.startDate > singleCapture.supplierProfit.endDate ||
        !["daily", "monthly", "yearly"].includes(singleCapture.supplierProfit.grouping))) ||
    (singleCapture.salesComparison !== null &&
      (!Array.isArray(singleCapture.salesComparison.companyCodes) ||
        singleCapture.salesComparison.companyCodes.length < 2 ||
        singleCapture.salesComparison.companyCodes.length > 20 ||
        new Set(singleCapture.salesComparison.companyCodes).size !==
          singleCapture.salesComparison.companyCodes.length ||
        singleCapture.salesComparison.companyCodes.some(
          (code) => typeof code !== "string" || !/^[A-Za-z0-9_-]{1,30}$/.test(code)
        ) ||
        !validDate(singleCapture.salesComparison.startDate) ||
        !validDate(singleCapture.salesComparison.endDate) ||
        singleCapture.salesComparison.startDate > singleCapture.salesComparison.endDate)) ||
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
