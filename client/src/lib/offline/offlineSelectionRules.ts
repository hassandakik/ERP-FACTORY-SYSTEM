export const BASIS = "offline-preparation-selections-v1" as const;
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

export function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

type SingleCapture = OfflinePreparationSelections["singleCapture"];
export function captureWithDefaults(input: Partial<OfflinePreparationSelections>): SingleCapture {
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
export function invalidStockQueryPage(value: SingleCapture["stockQueryPage"]) {
  return (
    value !== null &&
    (!positiveId(value.page) ||
      ![25, 50, 100].includes(value.pageSize) ||
      typeof value.search !== "string" ||
      value.search.length > 100 ||
      value.search.includes("\0"))
  );
}
export function invalidOffloadSearch(value: SingleCapture["offloadSearch"]) {
  return (
    value !== null &&
    (typeof value !== "string" ||
      value.trim() !== value ||
      value.length < 2 ||
      value.length > 100 ||
      value.includes("\0"))
  );
}
export function invalidLocationStockMovements(value: SingleCapture["locationStockMovements"]) {
  return (
    value !== null &&
    (!positiveId(value.locationId) ||
      !positiveId(value.stockItemId) ||
      !validYear(value.year) ||
      !validMonth(value.month))
  );
}
export function invalidLedgerMonthly(value: SingleCapture["ledgerMonthly"]) {
  return value !== null && (!positiveId(value.accountId) || !validYear(value.year));
}
export function invalidLedgerPeriod(value: SingleCapture["ledgerPeriod"]) {
  return value !== null && (!positiveId(value.accountId) || !validYear(value.year) || !validMonth(value.month));
}
export function invalidPosDaybook(value: SingleCapture["posDaybook"]) {
  return value !== null && (!positiveId(value.locationId) || !validDate(value.date));
}
export function invalidSupplierProfit(value: SingleCapture["supplierProfit"]) {
  return (
    value !== null &&
    (!positiveId(value.supplierId) ||
      (value.groupId !== null && !positiveId(value.groupId)) ||
      !validDate(value.startDate) ||
      !validDate(value.endDate) ||
      value.startDate > value.endDate ||
      !["daily", "monthly", "yearly"].includes(value.grouping))
  );
}
export function invalidSalesComparison(value: SingleCapture["salesComparison"]) {
  return (
    value !== null &&
    (!Array.isArray(value.companyCodes) ||
      value.companyCodes.length < 2 ||
      value.companyCodes.length > 20 ||
      new Set(value.companyCodes).size !== value.companyCodes.length ||
      value.companyCodes.some((code) => typeof code !== "string" || !/^[A-Za-z0-9_-]{1,30}$/.test(code)) ||
      !validDate(value.startDate) ||
      !validDate(value.endDate) ||
      value.startDate > value.endDate)
  );
}

function positiveId(id: number) {
  return Number.isSafeInteger(id) && id > 0;
}
function validYear(year: number) {
  return Number.isSafeInteger(year) && year >= 2000 && year <= 2100;
}
function validMonth(month: number) {
  return Number.isSafeInteger(month) && month >= 1 && month <= 12;
}
export function invalidBasicCapture(singleCapture: SingleCapture) {
  return (
    typeof singleCapture.containers !== "boolean" ||
    typeof singleCapture.accounts !== "boolean" ||
    typeof singleCapture.parties !== "boolean" ||
    typeof singleCapture.posCustomers !== "boolean" ||
    typeof singleCapture.combinedInventory !== "boolean" ||
    (singleCapture.priceListLocationId !== null &&
      (!Number.isSafeInteger(singleCapture.priceListLocationId) || singleCapture.priceListLocationId <= 0))
  );
}
export function invalidFinancialDates(singleCapture: SingleCapture) {
  return (
    (singleCapture.netPositionToDate !== null && !validDate(singleCapture.netPositionToDate)) ||
    (singleCapture.netProfitStartDate !== null && !validDate(singleCapture.netProfitStartDate)) ||
    (singleCapture.netProfitEndDate !== null && !validDate(singleCapture.netProfitEndDate)) ||
    (singleCapture.netProfitStartDate === null) !== (singleCapture.netProfitEndDate === null) ||
    (singleCapture.netProfitStartDate !== null &&
      singleCapture.netProfitEndDate !== null &&
      singleCapture.netProfitStartDate > singleCapture.netProfitEndDate)
  );
}
export function invalidStockScope(singleCapture: SingleCapture) {
  return (
    (singleCapture.openingStockLocationIds !== null &&
      (!Array.isArray(singleCapture.openingStockLocationIds) ||
        singleCapture.openingStockLocationIds.length > 100 ||
        singleCapture.openingStockLocationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(singleCapture.openingStockLocationIds).size !== singleCapture.openingStockLocationIds.length)) ||
    (singleCapture.transferHistory !== null &&
      (!validDate(singleCapture.transferHistory.startDate) ||
        !validDate(singleCapture.transferHistory.endDate) ||
        singleCapture.transferHistory.startDate > singleCapture.transferHistory.endDate))
  );
}
