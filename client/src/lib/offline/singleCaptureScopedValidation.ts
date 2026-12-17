import { offlineError } from "./offlineError";
import type { SingleCaptureSpec as Spec } from "./singleCaptureSpecs";
import {
  captureUrl,
  dateScopeMismatch,
  invalidCapturedAt,
  invalidEnvelope,
  lengthMismatch,
  rowsOverLimit,
  type CaptureRecord,
  type Shape,
  type ShapeValidator,
} from "./singleCaptureValidation";

const LOCATION_STOCK_MOVEMENTS_SOURCE =
  /^\/api\/offline-reports\/location-stock-movements\/(\d+)\/stock-items\/(\d+)\/vouchers\/(\d{4})\/(\d{1,2})$/;

function stockQueryScopeMismatch(record: CaptureRecord, scope: CaptureRecord | undefined, url: URL) {
  return (
    !scope ||
    scope.page !== Number(url.searchParams.get("page")) ||
    scope.pageSize !== Number(url.searchParams.get("pageSize")) ||
    scope.search !== (url.searchParams.get("search") ?? "") ||
    record.page !== scope.page ||
    record.pageSize !== scope.pageSize
  );
}

function stockQueryTotalsMismatch(record: CaptureRecord, data: unknown[]) {
  return (
    !Number.isSafeInteger(record.total) ||
    Number(record.total) < data.length ||
    !Number.isSafeInteger(record.totalPages) ||
    record.totalPages !== Math.ceil(Number(record.total) / Number(record.pageSize)) ||
    Number(record.page) > Math.max(1, Number(record.totalPages))
  );
}

function validateStockQueryPage(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const scope = record?.scope as CaptureRecord | undefined;
  const url = captureUrl(spec);
  if (
    !record ||
    record.basisVersion !== "offline-stock-query-page-v1" ||
    record.companyId !== companyId ||
    record.completePage !== true ||
    stockQueryScopeMismatch(record, scope, url) ||
    !Array.isArray(record.data) ||
    record.data.length > spec.maxRows ||
    stockQueryTotalsMismatch(record, record.data)
  )
    throw offlineError("OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID");
}

function validateOffloadSearch(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const url = captureUrl(spec);
  if (
    invalidEnvelope(record, "offline-offload-search-v1", companyId) ||
    record.query !== url.searchParams.get("q") ||
    rowsOverLimit(record.rows, spec.maxRows)
  )
    throw offlineError("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
}

function movementScopeMismatch(scope: CaptureRecord, match: RegExpMatchArray) {
  return (
    scope.locationId !== Number(match[1]) ||
    scope.stockItemId !== Number(match[2]) ||
    scope.year !== Number(match[3]) ||
    scope.month !== Number(match[4])
  );
}

function movementDataMismatch(data: CaptureRecord | undefined, scope: CaptureRecord, maxRows: number) {
  const stockItem = data?.stockItem as CaptureRecord | undefined;
  const location = data?.location as CaptureRecord | undefined;
  return (
    !data ||
    stockItem?.id !== scope.stockItemId ||
    location?.id !== scope.locationId ||
    data.year !== scope.year ||
    data.month !== scope.month ||
    rowsOverLimit(data.transactions, maxRows)
  );
}

function validateLocationStockMovements(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const scope = record?.scope as CaptureRecord | undefined;
  const match = spec.sourceUrl?.match(LOCATION_STOCK_MOVEMENTS_SOURCE);
  const data = record.data as CaptureRecord | undefined;
  if (
    invalidEnvelope(record, "offline-location-stock-movements-v1", companyId) ||
    !match ||
    !scope ||
    movementScopeMismatch(scope, match) ||
    movementDataMismatch(data, scope, spec.maxRows)
  )
    throw offlineError("OFFLINE_LOCATION_STOCK_MOVEMENTS_CAPTURE_INVALID");
}

function validateLedgerMonthly(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const scope = record.scope as CaptureRecord | null;
  const data = record.data as CaptureRecord | null;
  const url = captureUrl(spec);
  if (
    invalidEnvelope(record, "offline-ledger-monthly-v1", companyId) ||
    invalidCapturedAt(record) ||
    !scope ||
    !data ||
    scope.accountId !== Number(url.pathname.split("/").at(-1)) ||
    dateScopeMismatch(scope, url) ||
    lengthMismatch(data.months, 12)
  )
    throw offlineError("OFFLINE_LEDGER_MONTHLY_CAPTURE_INVALID");
}

function validateLedgerPeriod(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const scope = record.scope as CaptureRecord | null;
  const data = record.data as CaptureRecord | null;
  const url = captureUrl(spec);
  if (
    invalidEnvelope(record, "offline-ledger-period-v1", companyId) ||
    invalidCapturedAt(record) ||
    !scope ||
    !data ||
    dateScopeMismatch(scope, url) ||
    data.companyId !== companyId ||
    Array.isArray(data.vouchers)
  )
    throw offlineError("OFFLINE_LEDGER_PERIOD_CAPTURE_INVALID");
}

function validatePosDaybook(value: unknown, spec: Spec, companyId: number) {
  const record = value as CaptureRecord;
  const scope = record.scope as CaptureRecord | null;
  const url = new URL(spec.sourceUrl ?? spec.url, "https://offline.invalid");
  if (
    invalidEnvelope(record, "offline-pos-daybook-v1", companyId) ||
    invalidCapturedAt(record) ||
    !scope ||
    scope.date !== url.searchParams.get("date") ||
    scope.locationId !== Number(url.searchParams.get("locationId")) ||
    !Array.isArray(record.rows) ||
    record.rows.length > spec.maxRows ||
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

export const SCOPED_SHAPE_VALIDATORS: Partial<Record<Shape, ShapeValidator>> = {
  stockQueryPage: validateStockQueryPage,
  offloadSearch: validateOffloadSearch,
  locationStockMovements: validateLocationStockMovements,
  ledgerMonthly: validateLedgerMonthly,
  ledgerPeriod: validateLedgerPeriod,
  posDaybook: validatePosDaybook,
};
