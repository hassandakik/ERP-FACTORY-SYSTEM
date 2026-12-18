import type { Spec } from "./offlineCaptureSpecs";
import { offlineError } from "./offlineError";

type CaptureValidator = (value: unknown, spec: Spec, companyId: number) => void;
const validators: Partial<Record<NonNullable<Spec["shape"]>, CaptureValidator>> = {
  combined: assertCombinedCapture,
  netPosition: assertNetPositionCapture,
  netProfit: assertNetProfitCapture,
  supplierProfit: assertSupplierProfitCapture,
  salesComparison: assertSalesComparisonCapture,
  salesSummary: assertSalesSummaryCapture,
  transferHistory: assertTransferHistoryCapture,
  stockInSales: assertStockInSalesCapture,
  itemMarket: assertItemMarketCapture,
  stockQueryPage: assertStockQueryPageCapture,
  offloadSearch: assertOffloadSearchCapture,
  locationStockMovements: assertLocationStockMovementsCapture,
  ledgerMonthly: assertLedgerMonthlyCapture,
  ledgerPeriod: assertLedgerPeriodCapture,
  posDaybook: assertPosDaybookCapture,
};

export function assertCompleteCapture(value: unknown, spec: Spec, response: Response, companyId: number) {
  const validate = spec.shape && validators[spec.shape];
  if (validate) return validate(value, spec, companyId);
  assertArrayCapture(value, spec, response);
}

function assertCombinedCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    invalidCompleteIdentity(record, "combined-inventory-atomic-v1", companyId) ||
    !validCaptureTime(record.capturedAt) ||
    !Array.isArray(record.locationIds) ||
    !record.locationIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
    !boundedCaptureRows(record.rows, spec.maxRows)
  )
    throw offlineError("OFFLINE_COMBINED_INVENTORY_CAPTURE_INVALID");
}

function assertNetPositionCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    invalidIdentity(record, "net-position-canonical-v3-3868", companyId) ||
    record.currency !== "USD" ||
    typeof record.asOf !== "string" ||
    !spec.url.endsWith(`toDate=${record.asOf}`) ||
    ![record.forUsTotal, record.onUsTotal, record.netPosition].every(
      (total) => typeof total === "number" && Number.isFinite(total)
    ) ||
    !validCaptureTime(record.capturedAt)
  )
    throw offlineError("OFFLINE_NET_POSITION_CAPTURE_INVALID");
}

function assertNetProfitCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidIdentity(record, "net-profit-statement-canonical-v1", companyId) ||
    record.currency !== "USD" ||
    !matchesCaptureDates(record, url) ||
    !validCaptureTime(record.capturedAt) ||
    !plainCapturePane(record.leftPane) ||
    !plainCapturePane(record.rightPane)
  )
    throw offlineError("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
}

function assertSupplierProfitCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    invalidCompleteIdentity(record, "supplier-profit-reconciliation-v1", companyId) ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true ||
    !boundedCaptureRows(record.items, spec.maxRows)
  )
    throw offlineError("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
}

function assertSalesComparisonCapture(value: unknown, spec: Spec) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  const codes = url.searchParams.get("companyFilter")?.split(",") ?? [];
  if (
    !record ||
    record.basisVersion !== "sales-comparison-exact-v1" ||
    record.complete !== true ||
    !Array.isArray(record.companyCodes) ||
    JSON.stringify(record.companyCodes) !== JSON.stringify(codes) ||
    !matchingCompanyCount(record.companyIds, codes.length) ||
    !matchingCompanyCount(record.companies, codes.length) ||
    !boundedCaptureRows(record.rows, spec.maxRows) ||
    !matchesCaptureDates(record, url)
  )
    throw offlineError("OFFLINE_SALES_COMPARISON_CAPTURE_INVALID");
}

function assertSalesSummaryCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  const scope = record.scope as Record<string, unknown> | null;
  if (
    invalidCompleteIdentity(record, "sales-summary-exact-v1", companyId) ||
    !validCaptureTime(record.capturedAt) ||
    invalidSalesSummaryScope(scope, url) ||
    !boundedCaptureRows(record.groups, spec.maxRows) ||
    !record.totals ||
    typeof record.totals !== "object"
  )
    throw offlineError("OFFLINE_SALES_SUMMARY_CAPTURE_INVALID");
}

function assertTransferHistoryCapture(value: unknown, spec: Spec) {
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

function assertStockInSalesCapture(value: unknown, spec: Spec) {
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

function assertItemMarketCapture(value: unknown, spec: Spec, companyId: number) {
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

function assertStockQueryPageCapture(value: unknown, spec: Spec, companyId: number) {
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

function assertOffloadSearchCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidCompleteIdentity(record, "offline-offload-search-v1", companyId) ||
    record.query !== url.searchParams.get("q") ||
    !boundedCaptureRows(record.rows, spec.maxRows)
  )
    throw offlineError("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
}

function assertLocationStockMovementsCapture(value: unknown, spec: Spec, companyId: number) {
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

function assertLedgerMonthlyCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record.scope as Record<string, unknown> | null;
  const data = record.data as Record<string, unknown> | null;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidCompleteIdentity(record, "offline-ledger-monthly-v1", companyId) ||
    !validCaptureTime(record.capturedAt) ||
    !scope ||
    !data ||
    scope.accountId !== Number(url.pathname.split("/").at(-1)) ||
    !matchesCaptureDates(scope, url) ||
    !Array.isArray(data.months) ||
    data.months.length !== 12
  )
    throw offlineError("OFFLINE_LEDGER_MONTHLY_CAPTURE_INVALID");
}

function assertLedgerPeriodCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record.scope as Record<string, unknown> | null;
  const data = record.data as Record<string, unknown> | null;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    invalidCompleteIdentity(record, "offline-ledger-period-v1", companyId) ||
    !validCaptureTime(record.capturedAt) ||
    !scope ||
    !data ||
    !matchesCaptureDates(scope, url) ||
    data.companyId !== companyId ||
    Array.isArray((data as Record<string, unknown>).vouchers)
  )
    throw offlineError("OFFLINE_LEDGER_PERIOD_CAPTURE_INVALID");
}

function assertPosDaybookCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record.scope as Record<string, unknown> | null;
  const url = new URL(spec.sourceUrl ?? spec.url, "https://offline.invalid");
  if (
    invalidCompleteIdentity(record, "offline-pos-daybook-v1", companyId) ||
    !validCaptureTime(record.capturedAt) ||
    !scope ||
    scope.date !== url.searchParams.get("date") ||
    scope.locationId !== Number(url.searchParams.get("locationId")) ||
    !boundedCaptureRows(record.rows, spec.maxRows) ||
    record.rows.some(
      (value) =>
        !value ||
        typeof value !== "object" ||
        (value as Record<string, unknown>).locationId !== scope.locationId ||
        (value as Record<string, unknown>).voucherDate !== scope.date
    )
  )
    throw offlineError("OFFLINE_POS_DAYBOOK_CAPTURE_INVALID");
}

function assertArrayCapture(value: unknown, spec: Spec, response: Response) {
  if (!Array.isArray(value) || value.length > spec.maxRows)
    throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INVALID`);
  const pages = Number(response.headers.get("X-Total-Pages") ?? "1");
  const total = Number(response.headers.get("X-Total-Count") ?? value.length);
  if (pages !== 1 || total !== value.length) throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INCOMPLETE`);
}

function invalidSalesSummaryScope(scope: Record<string, unknown> | null, url: URL) {
  const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
  return (
    !scope ||
    !matchesCaptureDates(scope, url) ||
    scope.grouping !== url.searchParams.get("grouping") ||
    scope.mergeView !== (url.searchParams.get("mergeView") === "true") ||
    scope.profitFilter !== url.searchParams.get("profitFilter") ||
    scope.search !== (url.searchParams.get("search") ?? "") ||
    JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) ||
    JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds"))
  );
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

function invalidIdentity(record: Record<string, unknown>, basisVersion: string, companyId: number) {
  return !record || record.basisVersion !== basisVersion || record.companyId !== companyId;
}
function invalidCompleteIdentity(record: Record<string, unknown>, basisVersion: string, companyId: number) {
  return invalidIdentity(record, basisVersion, companyId) || record.complete !== true;
}
function validCaptureTime(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
function boundedCaptureRows(value: unknown, maxRows: number): value is unknown[] {
  return Array.isArray(value) && value.length <= maxRows;
}
function plainCapturePane(value: unknown) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function matchingCompanyCount(value: unknown, count: number) {
  return Array.isArray(value) && value.length === count;
}
function matchesCaptureDates(value: Record<string, unknown>, url: URL) {
  return value.startDate === url.searchParams.get("startDate") && value.endDate === url.searchParams.get("endDate");
}
