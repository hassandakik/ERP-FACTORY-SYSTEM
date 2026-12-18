import type { Spec } from "./offlineCaptureSpecs";

export function assertStockQueryPageCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const scope = record?.scope as Record<string, unknown> | undefined;
  const url = new URL(spec.url, "https://offline.invalid");
  const hasInvalidPageTotals = () =>
    !Array.isArray(record.data) ||
    record.data.length > spec.maxRows ||
    !Number.isSafeInteger(record.total) ||
    Number(record.total) < record.data.length ||
    !Number.isSafeInteger(record.totalPages) ||
    record.totalPages !== Math.ceil(Number(record.total) / Number(record.pageSize)) ||
    Number(record.page) > Math.max(1, Number(record.totalPages));
  const hasMismatchedPageScope = () =>
    !scope ||
    scope.page !== Number(url.searchParams.get("page")) ||
    scope.pageSize !== Number(url.searchParams.get("pageSize")) ||
    scope.search !== (url.searchParams.get("search") ?? "") ||
    record.page !== scope.page ||
    record.pageSize !== scope.pageSize;
  if (
    !record ||
    record.basisVersion !== "offline-stock-query-page-v1" ||
    record.companyId !== companyId ||
    record.completePage !== true ||
    hasMismatchedPageScope() ||
    hasInvalidPageTotals()
  )
    throw new Error("OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID");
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
  const hasMismatchedMovementScope = (scope: Record<string, unknown>) =>
    !match ||
    scope.locationId !== Number(match[1]) ||
    scope.stockItemId !== Number(match[2]) ||
    scope.year !== Number(match[3]) ||
    scope.month !== Number(match[4]);
  const hasInvalidMovementMetadata = () =>
    !record ||
    record.basisVersion !== "offline-location-stock-movements-v1" ||
    record.companyId !== companyId ||
    record.complete !== true;
  const hasInvalidMovementData = (scope: Record<string, unknown>) =>
    !data ||
    stockItem?.id !== scope.stockItemId ||
    location?.id !== scope.locationId ||
    data.year !== scope.year ||
    data.month !== scope.month ||
    !Array.isArray(data.transactions) ||
    data.transactions.length > spec.maxRows;
  if (
    hasInvalidMovementMetadata() ||
    !scope ||
    hasMismatchedMovementScope(scope) ||
    hasInvalidMovementData(scope)
  )
    throw new Error("OFFLINE_LOCATION_STOCK_MOVEMENTS_CAPTURE_INVALID");
}
