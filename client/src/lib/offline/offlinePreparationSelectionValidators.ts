/**
 * Field validators for saved offline preparation selections. A selection comes back from
 * localStorage, so every field is checked again before it drives a download.
 */
import type { DaybookPreparationSelection, OfflinePreparationSelections } from "./offlinePreparationSelections";

type Selections = OfflinePreparationSelections;
type SingleCapture = Selections["singleCapture"];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GROUPINGS = ["daily", "monthly", "yearly"];

export function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Two valid dates, the first not after the second. */
const validRange = (startDate: string, endDate: string) =>
  validDate(startDate) && validDate(endDate) && startDate <= endDate;

const positiveId = (value: number) => Number.isSafeInteger(value) && value > 0;

const validYear = (value: number) => Number.isSafeInteger(value) && value >= 2000 && value <= 2100;

const validMonth = (value: number) => Number.isSafeInteger(value) && value >= 1 && value <= 12;

/** At most 100 distinct positive ids. */
const validIdList = (ids: number[]) =>
  Array.isArray(ids) && [...ids].every(positiveId) && new Set(ids).size === ids.length && ids.length <= 100;

/** A free-text search of at most 100 characters with no NUL. */
const validSearch = (value: string) => typeof value === "string" && value.length <= 100 && !value.includes("\0");

const nullOr = <T>(value: T | null, valid: (value: T) => boolean) => value === null || valid(value);

export function validDaybook(scope: DaybookPreparationSelection) {
  return (
    typeof scope.enabled === "boolean" &&
    validRange(scope.startDate, scope.endDate) &&
    ["asc", "desc"].includes(scope.sort) &&
    typeof scope.hideHistoricalOtw === "boolean" &&
    [100, 250].includes(scope.pageSize)
  );
}

export function validInventory(inventory: Selections["inventory"]) {
  return (
    typeof inventory.enabled === "boolean" &&
    nullOr(inventory.locationId, positiveId) &&
    [100, 250].includes(inventory.pageSize)
  );
}

export function validStockItems(stockItems: Selections["stockItems"]) {
  return (
    typeof stockItems.enabled === "boolean" &&
    validSearch(stockItems.search) &&
    ["all", "true", "false"].includes(stockItems.active) &&
    [100, 250].includes(stockItems.pageSize)
  );
}

export function validSalesDetail(salesDetail: Selections["salesDetail"]) {
  return (
    typeof salesDetail.enabled === "boolean" &&
    validRange(salesDetail.startDate, salesDetail.endDate) &&
    validIdList(salesDetail.locationIds) &&
    validIdList(salesDetail.stockGroupIds) &&
    validSearch(salesDetail.search) &&
    [25, 50, 100].includes(salesDetail.pageSize)
  );
}

/** Net profit dates come as a pair: both absent, or a valid range. */
function validNetProfitDates({ netProfitStartDate: start, netProfitEndDate: end }: SingleCapture) {
  return (
    nullOr(start, validDate) &&
    nullOr(end, validDate) &&
    (start === null) === (end === null) &&
    (start === null || end === null || start <= end)
  );
}

function validCaptureFlags(capture: SingleCapture) {
  return (
    typeof capture.containers === "boolean" &&
    typeof capture.accounts === "boolean" &&
    typeof capture.parties === "boolean" &&
    typeof capture.posCustomers === "boolean" &&
    typeof capture.combinedInventory === "boolean" &&
    nullOr(capture.priceListLocationId, positiveId) &&
    nullOr(capture.netPositionToDate, validDate) &&
    validNetProfitDates(capture)
  );
}

type Capture<K extends keyof SingleCapture> = NonNullable<SingleCapture[K]>;

const validStockInSales = (value: Capture<"stockInSales">) =>
  validRange(value.startDate, value.endDate) &&
  GROUPINGS.includes(value.grouping) &&
  validIdList(value.locationIds) &&
  validIdList(value.stockGroupIds) &&
  validSearch(value.search);

const validGroupName = (name: string) =>
  typeof name === "string" &&
  !!name.trim() &&
  name === name.trim() &&
  name.length <= 100 &&
  !name.includes(",") &&
  !name.includes("\0");

const validItemMarket = (value: Capture<"itemMarket">) =>
  validRange(value.startDate, value.endDate) &&
  Array.isArray(value.stockGroupNames) &&
  value.stockGroupNames.length <= 100 &&
  new Set(value.stockGroupNames).size === value.stockGroupNames.length &&
  value.stockGroupNames.every(validGroupName) &&
  validSearch(value.search);

const validStockQueryPage = (value: Capture<"stockQueryPage">) =>
  positiveId(value.page) && [25, 50, 100].includes(value.pageSize) && validSearch(value.search);

const validOffloadSearch = (value: string) =>
  typeof value === "string" &&
  value.trim() === value &&
  value.length >= 2 &&
  value.length <= 100 &&
  !value.includes("\0");

const validLocationMovements = (value: Capture<"locationStockMovements">) =>
  positiveId(value.locationId) && positiveId(value.stockItemId) && validYear(value.year) && validMonth(value.month);

const validLedgerMonthly = (value: Capture<"ledgerMonthly">) => positiveId(value.accountId) && validYear(value.year);

const validLedgerPeriod = (value: Capture<"ledgerPeriod">) =>
  positiveId(value.accountId) && validYear(value.year) && validMonth(value.month);

const validPosDaybook = (value: Capture<"posDaybook">) => positiveId(value.locationId) && validDate(value.date);

const validSupplierProfit = (value: Capture<"supplierProfit">) =>
  positiveId(value.supplierId) &&
  nullOr(value.groupId, positiveId) &&
  validRange(value.startDate, value.endDate) &&
  GROUPINGS.includes(value.grouping);

const validCompanyCodes = (codes: string[]) =>
  Array.isArray(codes) &&
  codes.length >= 2 &&
  codes.length <= 20 &&
  new Set(codes).size === codes.length &&
  codes.every((code) => typeof code === "string" && /^[A-Za-z0-9_-]{1,30}$/.test(code));

const validSalesComparison = (value: Capture<"salesComparison">) =>
  validCompanyCodes(value.companyCodes) && validRange(value.startDate, value.endDate);

const validSalesSummary = (value: Capture<"salesSummary">) =>
  validRange(value.startDate, value.endDate) &&
  GROUPINGS.includes(value.grouping) &&
  typeof value.mergeView === "boolean" &&
  ["all", "positive", "negative"].includes(value.profitFilter) &&
  validSearch(value.search) &&
  validIdList(value.locationIds) &&
  validIdList(value.stockGroupIds);

function validStockCaptures(capture: SingleCapture) {
  return (
    nullOr(capture.openingStockLocationIds, validIdList) &&
    nullOr(capture.transferHistory, (value) => validRange(value.startDate, value.endDate)) &&
    nullOr(capture.stockInSales, validStockInSales) &&
    nullOr(capture.itemMarket, validItemMarket) &&
    nullOr(capture.stockQueryPage, validStockQueryPage) &&
    nullOr(capture.offloadSearch, validOffloadSearch) &&
    nullOr(capture.locationStockMovements, validLocationMovements)
  );
}

function validReportCaptures(capture: SingleCapture) {
  return (
    nullOr(capture.ledgerMonthly, validLedgerMonthly) &&
    nullOr(capture.ledgerPeriod, validLedgerPeriod) &&
    nullOr(capture.posDaybook, validPosDaybook) &&
    nullOr(capture.supplierProfit, validSupplierProfit) &&
    nullOr(capture.salesComparison, validSalesComparison) &&
    nullOr(capture.salesSummary, validSalesSummary)
  );
}

export const validSingleCapture = (capture: SingleCapture) =>
  validCaptureFlags(capture) && validStockCaptures(capture) && validReportCaptures(capture);

/** Days covered by an optional date range; an absent range covers none. */
export const rangeDays = (range: { startDate: string; endDate: string } | null) =>
  range ? (Date.parse(range.endDate) - Date.parse(range.startDate)) / 86_400_000 : 0;
