import { offlineError } from "./offlineError";
import type { SingleCaptureSpec as Spec } from "./singleCaptureSpecs";

type CaptureRecord = Record<string, unknown>;
type Shape = NonNullable<Spec["shape"]>;
type ShapeValidator = (value: unknown, spec: Spec, companyId: number) => void;

// Each check below keeps the original condition order, so a refused capture
// raises the same code it did before the checks were grouped.
function invalidOwner(record: CaptureRecord, basisVersion: string, companyId: number) {
  return !record || record.basisVersion !== basisVersion || record.companyId !== companyId;
}

function invalidEnvelope(record: CaptureRecord, basisVersion: string, companyId: number) {
  return invalidOwner(record, basisVersion, companyId) || record.complete !== true;
}

function invalidCapturedAt(record: CaptureRecord) {
  return typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt));
}

function rowsOverLimit(rows: unknown, maxRows: number) {
  return !Array.isArray(rows) || rows.length > maxRows;
}

function lengthMismatch(list: unknown, length: number) {
  return !Array.isArray(list) || list.length !== length;
}

function notObject(value: unknown) {
  return !value || typeof value !== "object" || Array.isArray(value);
}

function captureUrl(spec: Spec) {
  return new URL(spec.url, "https://offline.invalid");
}

function dateScopeMismatch(scope: CaptureRecord, url: URL) {
  return scope.startDate !== url.searchParams.get("startDate") || scope.endDate !== url.searchParams.get("endDate");
}

function validateCombined(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  if (
    invalidEnvelope(record, "combined-inventory-atomic-v1", companyId) ||
    invalidCapturedAt(record) ||
    !Array.isArray(record.locationIds) ||
    !record.locationIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
    rowsOverLimit(record.rows, spec.maxRows)
  )
    throw offlineError("OFFLINE_COMBINED_INVENTORY_CAPTURE_INVALID");
}

function validateNetPosition(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  if (
    invalidOwner(record, "net-position-canonical-v3-3868", companyId) ||
    record.currency !== "USD" ||
    typeof record.asOf !== "string" ||
    !spec.url.endsWith(`toDate=${record.asOf}`) ||
    ![record.forUsTotal, record.onUsTotal, record.netPosition].every(
      (total) => typeof total === "number" && Number.isFinite(total)
    ) ||
    invalidCapturedAt(record)
  )
    throw offlineError("OFFLINE_NET_POSITION_CAPTURE_INVALID");
}

function validateNetProfit(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const url = captureUrl(spec);
  if (
    invalidOwner(record, "net-profit-statement-canonical-v1", companyId) ||
    record.currency !== "USD" ||
    dateScopeMismatch(record, url) ||
    invalidCapturedAt(record) ||
    notObject(record.leftPane) ||
    notObject(record.rightPane)
  )
    throw offlineError("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
}

function validateSupplierProfit(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  if (
    invalidEnvelope(record, "supplier-profit-reconciliation-v1", companyId) ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true ||
    rowsOverLimit(record.items, spec.maxRows)
  )
    throw offlineError("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
}

function comparisonCompanyCodes(url: URL) {
  return url.searchParams.get("companyFilter")?.split(",") ?? [];
}

function validateSalesComparison(value: unknown, spec: Spec) {
  const record = value as CaptureRecord;
  const url = captureUrl(spec);
  const codes = comparisonCompanyCodes(url);
  if (
    !record ||
    record.basisVersion !== "sales-comparison-exact-v1" ||
    record.complete !== true ||
    !Array.isArray(record.companyCodes) ||
    JSON.stringify(record.companyCodes) !== JSON.stringify(codes) ||
    lengthMismatch(record.companyIds, codes.length) ||
    lengthMismatch(record.companies, codes.length) ||
    rowsOverLimit(record.rows, spec.maxRows) ||
    dateScopeMismatch(record, url)
  )
    throw offlineError("OFFLINE_SALES_COMPARISON_CAPTURE_INVALID");
}

function salesSummaryScopeMismatch(scope: CaptureRecord | null, url: URL) {
  const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
  return (
    !scope ||
    dateScopeMismatch(scope, url) ||
    scope.grouping !== url.searchParams.get("grouping") ||
    scope.mergeView !== (url.searchParams.get("mergeView") === "true") ||
    scope.profitFilter !== url.searchParams.get("profitFilter") ||
    scope.search !== (url.searchParams.get("search") ?? "") ||
    JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) ||
    JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds"))
  );
}

function validateSalesSummary(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const url = captureUrl(spec);
  const scope = record.scope as CaptureRecord | null;
  if (
    invalidEnvelope(record, "sales-summary-exact-v1", companyId) ||
    invalidCapturedAt(record) ||
    salesSummaryScopeMismatch(scope, url) ||
    rowsOverLimit(record.groups, spec.maxRows) ||
    !record.totals ||
    typeof record.totals !== "object"
  )
    throw offlineError("OFFLINE_SALES_SUMMARY_CAPTURE_INVALID");
}

function validateTransferHistory(value: unknown, spec: Spec) {
  const url = captureUrl(spec);
  const startDate = url.searchParams.get("startDate") ?? "";
  const endDate = url.searchParams.get("endDate") ?? "";
  const rows = value as Array<Record<string, unknown>>;
  if (
    !Array.isArray(rows) ||
    rows.length > spec.maxRows ||
    rows.some(
      (row) =>
        !row ||
        typeof row !== "object" ||
        typeof row.voucherNumber !== "string" ||
        typeof row.voucherDate !== "string" ||
        row.voucherDate < startDate ||
        row.voucherDate > endDate ||
        ![true, false, null].includes(row.inventoryApplied as boolean | null) ||
        typeof row.sourceLocationName !== "string" ||
        typeof row.destinationLocationName !== "string" ||
        !Number.isSafeInteger(row.itemCount) ||
        Number(row.itemCount) < 0 ||
        !Array.isArray(row.stockItemNames) ||
        row.stockItemNames.length > 1_000 ||
        row.stockItemNames.some((name) => typeof name !== "string") ||
        typeof row.createdAt !== "string" ||
        !Number.isFinite(Date.parse(row.createdAt))
    )
  )
    throw offlineError("OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID");
}

const STOCK_IN_SALES_METRICS = [
  "openingStockQty",
  "stockInQty",
  "stockOutQty",
  "closingStockQty",
  "closingStockValue",
  "totalSales",
  "costProfit",
];

function validStockInSalesMetrics(candidate: unknown) {
  const numeric = (metric: unknown) => typeof metric === "number" && Number.isFinite(metric);
  return (
    !!candidate &&
    typeof candidate === "object" &&
    STOCK_IN_SALES_METRICS.every((key) => numeric((candidate as Record<string, unknown>)[key]))
  );
}

function invalidStockInSalesRow(candidate: unknown, url: URL) {
  const row = candidate as Record<string, unknown>;
  return (
    !row ||
    typeof row !== "object" ||
    typeof row.periodKey !== "string" ||
    typeof row.periodStart !== "string" ||
    typeof row.periodEnd !== "string" ||
    row.periodStart < (url.searchParams.get("startDate") ?? "") ||
    row.periodEnd > (url.searchParams.get("endDate") ?? "") ||
    !validStockInSalesMetrics(row)
  );
}

function validateStockInSales(value: unknown, spec: Spec) {
  const record = value as CaptureRecord;
  const url = captureUrl(spec);
  if (
    !record ||
    !Array.isArray(record.rows) ||
    record.rows.length > spec.maxRows ||
    record.rowCount !== record.rows.length ||
    !validStockInSalesMetrics(record.summary) ||
    record.rows.some((candidate) => invalidStockInSalesRow(candidate, url))
  )
    throw offlineError("OFFLINE_STOCK_IN_SALES_CAPTURE_INVALID");
}

function validateItemMarket(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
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

export const REPORT_SHAPE_VALIDATORS: Partial<Record<Shape, ShapeValidator>> = {
  combined: validateCombined,
  netPosition: validateNetPosition,
  netProfit: validateNetProfit,
  supplierProfit: validateSupplierProfit,
  salesComparison: validateSalesComparison,
  salesSummary: validateSalesSummary,
  transferHistory: validateTransferHistory,
  stockInSales: validateStockInSales,
  itemMarket: validateItemMarket,
};

export { captureUrl, dateScopeMismatch, invalidCapturedAt, invalidEnvelope, lengthMismatch, rowsOverLimit };
export type { CaptureRecord, Shape, ShapeValidator };
