import type { Spec } from "./offlineCaptureSpecs";
import { offlineError } from "./offlineError";
import {
  assertTransferHistoryCapture,
  assertStockInSalesCapture,
  assertItemMarketCapture,
  assertStockQueryPageCapture,
  assertOffloadSearchCapture,
  assertLocationStockMovementsCapture,
  invalidIdentity,
  invalidCompleteIdentity,
  validCaptureTime,
  boundedCaptureRows,
  plainCapturePane,
  matchingCompanyCount,
  matchesCaptureDates,
} from "./stockCaptureValidation";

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
