import type { DaybookPreparationSelection, OfflinePreparationSelections } from "./offlinePreparationSelections";

type SingleCapture = OfflinePreparationSelections["singleCapture"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function invalidStockItems(stockItems: OfflinePreparationSelections["stockItems"]) {
  return (
    typeof stockItems.enabled !== "boolean" ||
    typeof stockItems.search !== "string" ||
    stockItems.search.length > 100 ||
    stockItems.search.includes("\0") ||
    !["all", "true", "false"].includes(stockItems.active) ||
    ![100, 250].includes(stockItems.pageSize)
  );
}

export function invalidSalesDetail(salesDetail: OfflinePreparationSelections["salesDetail"]) {
  return (
    typeof salesDetail.enabled !== "boolean" ||
    invalidDateRange(salesDetail) ||
    invalidIdFilters(salesDetail.locationIds, salesDetail.stockGroupIds) ||
    invalidSearch(salesDetail.search) ||
    ![25, 50, 100].includes(salesDetail.pageSize)
  );
}

function invalidStockInSales(singleCapture: SingleCapture) {
  return (
    singleCapture.stockInSales !== null &&
    (invalidDateRange(singleCapture.stockInSales) ||
      !["daily", "monthly", "yearly"].includes(singleCapture.stockInSales.grouping) ||
      invalidIdFilters(singleCapture.stockInSales.locationIds, singleCapture.stockInSales.stockGroupIds) ||
      invalidSearch(singleCapture.stockInSales.search))
  );
}

function invalidItemMarket(singleCapture: SingleCapture) {
  return (
    singleCapture.itemMarket !== null &&
    (invalidDateRange(singleCapture.itemMarket) ||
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
      invalidSearch(singleCapture.itemMarket.search))
  );
}

function invalidSalesSummary(singleCapture: SingleCapture) {
  return (
    singleCapture.salesSummary !== null &&
    (invalidDateRange(singleCapture.salesSummary) ||
      !["daily", "monthly", "yearly"].includes(singleCapture.salesSummary.grouping) ||
      typeof singleCapture.salesSummary.mergeView !== "boolean" ||
      !["all", "positive", "negative"].includes(singleCapture.salesSummary.profitFilter) ||
      invalidSearch(singleCapture.salesSummary.search) ||
      invalidIdFilters(singleCapture.salesSummary.locationIds, singleCapture.salesSummary.stockGroupIds))
  );
}

export function invalidDaybook(scope: DaybookPreparationSelection) {
  return (
    typeof scope.enabled !== "boolean" ||
    !validDate(scope.startDate) ||
    !validDate(scope.endDate) ||
    scope.startDate > scope.endDate ||
    !["asc", "desc"].includes(scope.sort) ||
    typeof scope.hideHistoricalOtw !== "boolean" ||
    ![100, 250].includes(scope.pageSize)
  );
}

export function invalidCapture(singleCapture: SingleCapture) {
  return (
    invalidBasicCapture(singleCapture) ||
    invalidFinancialDates(singleCapture) ||
    invalidStockScope(singleCapture) ||
    invalidStockInSales(singleCapture) ||
    invalidItemMarket(singleCapture) ||
    invalidExactPageCapture(singleCapture) ||
    invalidSupplierProfit(singleCapture.supplierProfit) ||
    invalidSalesComparison(singleCapture.salesComparison) ||
    invalidSalesSummary(singleCapture)
  );
}
function invalidStockQueryPage(value: SingleCapture["stockQueryPage"]) {
  return (
    value !== null &&
    (!positiveId(value.page) ||
      ![25, 50, 100].includes(value.pageSize) ||
      typeof value.search !== "string" ||
      value.search.length > 100 ||
      value.search.includes("\0"))
  );
}
function invalidOffloadSearch(value: SingleCapture["offloadSearch"]) {
  return (
    value !== null &&
    (typeof value !== "string" ||
      value.trim() !== value ||
      value.length < 2 ||
      value.length > 100 ||
      value.includes("\0"))
  );
}
function invalidLocationStockMovements(value: SingleCapture["locationStockMovements"]) {
  return (
    value !== null &&
    (!positiveId(value.locationId) ||
      !positiveId(value.stockItemId) ||
      !validYear(value.year) ||
      !validMonth(value.month))
  );
}
function invalidLedgerMonthly(value: SingleCapture["ledgerMonthly"]) {
  return value !== null && (!positiveId(value.accountId) || !validYear(value.year));
}
function invalidLedgerPeriod(value: SingleCapture["ledgerPeriod"]) {
  return value !== null && (!positiveId(value.accountId) || !validYear(value.year) || !validMonth(value.month));
}
function invalidPosDaybook(value: SingleCapture["posDaybook"]) {
  return value !== null && (!positiveId(value.locationId) || !validDate(value.date));
}
function invalidSupplierProfit(value: SingleCapture["supplierProfit"]) {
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
function invalidSalesComparison(value: SingleCapture["salesComparison"]) {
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
function invalidBasicCapture(singleCapture: SingleCapture) {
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
function invalidFinancialDates(singleCapture: SingleCapture) {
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
function invalidStockScope(singleCapture: SingleCapture) {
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

function invalidExactPageCapture(singleCapture: SingleCapture) {
  return (
    invalidStockQueryPage(singleCapture.stockQueryPage) ||
    invalidOffloadSearch(singleCapture.offloadSearch) ||
    invalidLocationStockMovements(singleCapture.locationStockMovements) ||
    invalidLedgerMonthly(singleCapture.ledgerMonthly) ||
    invalidLedgerPeriod(singleCapture.ledgerPeriod) ||
    invalidPosDaybook(singleCapture.posDaybook)
  );
}

function invalidDateRange(scope: { startDate: string; endDate: string }) {
  return !validDate(scope.startDate) || !validDate(scope.endDate) || scope.startDate > scope.endDate;
}
function invalidSearch(search: string) {
  return typeof search !== "string" || search.length > 100 || search.includes("\0");
}
function invalidIdFilters(locationIds: number[], stockGroupIds: number[]) {
  return (
    !Array.isArray(locationIds) ||
    !Array.isArray(stockGroupIds) ||
    [...locationIds, ...stockGroupIds].some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(locationIds).size !== locationIds.length ||
    new Set(stockGroupIds).size !== stockGroupIds.length ||
    locationIds.length > 100 ||
    stockGroupIds.length > 100
  );
}
