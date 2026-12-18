import type { Spec } from "./offlineCaptureSpecs";

export function assertCombinedCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    !record ||
    record.basisVersion !== "combined-inventory-atomic-v1" ||
    record.companyId !== companyId ||
    record.complete !== true ||
    invalidCaptureTime(record.capturedAt) ||
    !Array.isArray(record.locationIds) ||
    !record.locationIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
    !Array.isArray(record.rows) ||
    record.rows.length > spec.maxRows
  )
    throw new Error("OFFLINE_COMBINED_INVENTORY_CAPTURE_INVALID");
}

export function assertNetPositionCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    !record ||
    record.basisVersion !== "net-position-canonical-v3-3868" ||
    record.companyId !== companyId ||
    record.currency !== "USD" ||
    typeof record.asOf !== "string" ||
    !spec.url.endsWith(`toDate=${record.asOf}`) ||
    ![record.forUsTotal, record.onUsTotal, record.netPosition].every(
      (total) => typeof total === "number" && Number.isFinite(total)
    ) ||
    invalidCaptureTime(record.capturedAt)
  )
    throw new Error("OFFLINE_NET_POSITION_CAPTURE_INVALID");
}

export function assertNetProfitCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    !record ||
    record.basisVersion !== "net-profit-statement-canonical-v1" ||
    record.companyId !== companyId ||
    record.currency !== "USD" ||
    record.startDate !== url.searchParams.get("startDate") ||
    record.endDate !== url.searchParams.get("endDate") ||
    invalidCaptureTime(record.capturedAt) ||
    invalidPane(record.leftPane) ||
    invalidPane(record.rightPane)
  )
    throw new Error("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
}

export function assertSupplierProfitCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  if (
    !record ||
    record.basisVersion !== "supplier-profit-reconciliation-v1" ||
    record.companyId !== companyId ||
    record.complete !== true ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true ||
    !Array.isArray(record.items) ||
    record.items.length > spec.maxRows
  )
    throw new Error("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
}

export function assertOffloadSearchCapture(value: unknown, spec: Spec, companyId: number) {
  const record = value as Record<string, unknown>;
  const url = new URL(spec.url, "https://offline.invalid");
  if (
    !record ||
    record.basisVersion !== "offline-offload-search-v1" ||
    record.companyId !== companyId ||
    record.complete !== true ||
    record.query !== url.searchParams.get("q") ||
    !Array.isArray(record.rows) ||
    record.rows.length > spec.maxRows
  )
    throw new Error("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
}

function invalidCaptureTime(value: unknown) {
  return typeof value !== "string" || !Number.isFinite(Date.parse(value));
}

function invalidPane(pane: unknown) {
  return !pane || typeof pane !== "object" || Array.isArray(pane);
}
