import type { Spec } from "./offlineCaptureSpecs";
import { offlineError } from "./offlineError";

export function assertTransferHistoryCapture(value: unknown, spec: Spec) {
  const url = new URL(spec.url, "https://offline.invalid");
  const startDate = url.searchParams.get("startDate") ?? "";
  const endDate = url.searchParams.get("endDate") ?? "";
  const rows = value as Array<Record<string, unknown>>;
  if (
    !Array.isArray(rows) ||
    rows.length > spec.maxRows ||
    rows.some(
      (row) =>
        !validTransferIdentity(row, startDate, endDate) ||
        !Number.isSafeInteger(row.itemCount) ||
        Number(row.itemCount) < 0 ||
        !Array.isArray(row.stockItemNames) ||
        row.stockItemNames.length > 1_000 ||
        row.stockItemNames.some((name) => typeof name !== "string") ||
        !validCaptureTime(row.createdAt)
    )
  )
    throw offlineError("OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID");
}

export function assertStockInSalesCapture(value: unknown, spec: Spec) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  const numeric = (candidate: unknown) => typeof candidate === "number" && Number.isFinite(candidate);
  const metricKeys = [
    "openingStockQty",
    "stockInQty",
    "stockOutQty",
    "closingStockQty",
    "closingStockValue",
    "totalSales",
    "costProfit",
  ];
  const validMetrics = (candidate: unknown) =>
    !!candidate &&
    typeof candidate === "object" &&
    metricKeys.every((key) => numeric((candidate as Record<string, unknown>)[key]));
  if (
    !record ||
    !boundedCaptureRows(record.rows, spec.maxRows) ||
    record.rowCount !== record.rows.length ||
    !validMetrics(record.summary) ||
    record.rows.some((candidate) => {
      const row = candidate as Record<string, unknown>;
      return (
        !row ||
        typeof row !== "object" ||
        typeof row.periodKey !== "string" ||
        typeof row.periodStart !== "string" ||
        typeof row.periodEnd !== "string" ||
        row.periodStart < (url.searchParams.get("startDate") ?? "") ||
        row.periodEnd > (url.searchParams.get("endDate") ?? "") ||
        !validMetrics(row)
      );
    })
  )
    throw offlineError("OFFLINE_STOCK_IN_SALES_CAPTURE_INVALID");
}

export function assertItemMarketCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const rows = record?.rows as Array<Record<string, unknown>> | undefined;
  const summaries = record?.companySummaries as Array<Record<string, unknown>> | undefined;
  if (
    !record ||
    !Array.isArray(rows) ||
    rows.length > spec.maxRows ||
    !Array.isArray(summaries) ||
    rows.some((row) => row.companyId !== companyId) ||
    summaries.length !== 1 ||
    summaries[0]?.companyId !== companyId ||
    !record.summary ||
    typeof record.summary !== "object"
  )
    throw offlineError("OFFLINE_ITEM_MARKET_CAPTURE_INVALID");
}

export function assertStockQueryPageCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record?.scope as Record<string, unknown> | undefined;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidIdentity(record, "offline-stock-query-page-v1", companyId) ||
    record.completePage !== true ||
    invalidStockQueryScope(scope, record, url) ||
    !boundedCaptureRows(record.data, spec.maxRows) ||
    !Number.isSafeInteger(record.total) ||
    Number(record.total) < record.data.length ||
    !Number.isSafeInteger(record.totalPages) ||
    record.totalPages !== Math.ceil(Number(record.total) / Number(record.pageSize)) ||
    Number(record.page) > Math.max(1, Number(record.totalPages))
  )
    throw offlineError("OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID");
}

export function assertOffloadSearchCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidCompleteIdentity(record, "offline-offload-search-v1", companyId) ||
    record.query !== url.searchParams.get("q") ||
    !boundedCaptureRows(record.rows, spec.maxRows)
  )
    throw offlineError("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
}

export function assertLocationStockMovementsCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record?.scope as Record<string, unknown> | undefined;
  const match = spec.sourceUrl?.match(
    /^\/api\/offline-reports\/location-stock-movements\/(\d+)\/stock-items\/(\d+)\/vouchers\/(\d{4})\/(\d{1,2})$/
  );
  const data = record.data as Record<string, unknown> | undefined;
  const stockItem = data?.stockItem as Record<string, unknown> | undefined;
  const location = data?.location as Record<string, unknown> | undefined;
  if (
    invalidCompleteIdentity(record, "offline-location-stock-movements-v1", companyId) ||
    !validLocationMovementScope(scope, match) ||
    !data ||
    stockItem?.id !== scope.stockItemId ||
    location?.id !== scope.locationId ||
    data.year !== scope.year ||
    data.month !== scope.month ||
    !boundedCaptureRows(data.transactions, spec.maxRows)
  )
    throw offlineError("OFFLINE_LOCATION_STOCK_MOVEMENTS_CAPTURE_INVALID");
}

function invalidStockQueryScope(scope: Record<string, unknown> | undefined, record: Record<string, unknown>, url: URL) {
  return (
    !scope ||
    scope.page !== Number(url.searchParams.get("page")) ||
    scope.pageSize !== Number(url.searchParams.get("pageSize")) ||
    scope.search !== (url.searchParams.get("search") ?? "") ||
    record.page !== scope.page ||
    record.pageSize !== scope.pageSize
  );
}

function validLocationMovementScope(
  scope: Record<string, unknown> | undefined,
  match: RegExpMatchArray | null | undefined
): scope is Record<string, unknown> {
  return !(
    !match ||
    !scope ||
    scope.locationId !== Number(match[1]) ||
    scope.stockItemId !== Number(match[2]) ||
    scope.year !== Number(match[3]) ||
    scope.month !== Number(match[4])
  );
}

function validTransferIdentity(row: Record<string, unknown>, startDate: string, endDate: string) {
  return !(
    !row ||
    typeof row !== "object" ||
    typeof row.voucherNumber !== "string" ||
    typeof row.voucherDate !== "string" ||
    row.voucherDate < startDate ||
    row.voucherDate > endDate ||
    ![true, false, null].includes(row.inventoryApplied as boolean | null) ||
    typeof row.sourceLocationName !== "string" ||
    typeof row.destinationLocationName !== "string"
  );
}

export function invalidIdentity(record: Record<string, unknown>, basisVersion: string, companyId: number) {
  return !record || record.basisVersion !== basisVersion || record.companyId !== companyId;
}
export function invalidCompleteIdentity(record: Record<string, unknown>, basisVersion: string, companyId: number) {
  return invalidIdentity(record, basisVersion, companyId) || record.complete !== true;
}
export function validCaptureTime(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
export function boundedCaptureRows(value: unknown, maxRows: number): value is unknown[] {
  return Array.isArray(value) && value.length <= maxRows;
}
export function plainCapturePane(value: unknown) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function matchingCompanyCount(value: unknown, count: number) {
  return Array.isArray(value) && value.length === count;
}
export function matchesCaptureDates(value: Record<string, unknown>, url: URL) {
  return value.startDate === url.searchParams.get("startDate") && value.endDate === url.searchParams.get("endDate");
}
