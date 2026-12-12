import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";

export type DispatchArticleRow = Report["comparison"]["articles"][number];
export type DispatchBaleRow = Report["scans"][number];
const n = (value: number | null | undefined): string | null =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : null;
const text = (value?: string) => (value?.trim() ? value : null);

const articles = ["article", "expected", "verified", "missing", "extra", "kg", "result"] as const;
export const dispatchArticleColumns = defineLoadedTableColumns<DispatchArticleRow, (typeof articles)[number]>(
  articles,
  {
    article: "Article / Product",
    expected: "Expected",
    verified: "Verified",
    missing: "Missing",
    extra: "Extra",
    kg: "KG",
    result: "Result",
  },
  {
    article: "text",
    expected: "number",
    verified: "number",
    missing: "number",
    extra: "number",
    kg: "number",
    result: "text",
  },
  {
    article: (a) => [a.articleCode, a.productName].filter(Boolean).join(" · ") || null,
    expected: (a) => n(a.expectedQty),
    verified: (a) => n(a.scannedQty),
    missing: (a) => n(a.missingQty),
    extra: (a) => n(a.extraQty),
    kg: (a) => n(a.scannedWeightKg),
    result: (a) => text(a.status),
  }
);

const bales = ["trip", "reference", "article", "product", "kg", "scanner"] as const;
export const dispatchBaleColumns = defineLoadedTableColumns<DispatchBaleRow, (typeof bales)[number]>(
  bales,
  {
    trip: "Trip",
    reference: "Bale Reference",
    article: "Article",
    product: "Product",
    kg: "KG",
    scanner: "Scanned by",
  },
  { trip: "number", reference: "text", article: "text", product: "text", kg: "number", scanner: "text" },
  {
    trip: (b) => n(b.dispatchNumber ?? 0),
    reference: (b) => text(b.baleReference),
    article: (b) => text(b.articleCode),
    product: (b) => text(b.productName),
    kg: (b) => n(b.weightKg),
    scanner: (b) => text(b.scannedBy),
  }
);

export function dispatchReportScope(report: Report, routeScope: string) {
  // Live refreshes preserve rules, while a different revision, order, trip or company resets them.
  return JSON.stringify([
    routeScope,
    report.loading.orderId,
    report.trip?.id,
    report.source,
    report.closure?.id,
    report.closure?.revision,
  ]);
}

const discrepancyFields = ["reference", "article", "reason", "scannedTrip", "expectedTrip", "kg"] as const;
export const discrepancySections = [
  ["missingBales", "Missing bale references"],
  ["unexpectedBales", "Unexpected scanned references"],
  ["crossTripBales", "Wrong-truck allocations"],
  ["duplicateBales", "Duplicate scan anomalies"],
] as const;

export function discrepancyReason(row: DispatchBaleRow) {
  return row.reason?.replace(/_/g, " ") || null;
}

export const dispatchDiscrepancyColumns = defineLoadedTableColumns<DispatchBaleRow, (typeof discrepancyFields)[number]>(
  discrepancyFields,
  {
    reference: "Bale Reference",
    article: "Article",
    reason: "Reason",
    scannedTrip: "Scanned Trip",
    expectedTrip: "Expected Trip",
    kg: "KG",
  },
  { reference: "text", article: "text", reason: "text", scannedTrip: "number", expectedTrip: "number", kg: "number" },
  {
    reference: (row) => text(row.baleReference),
    article: (row) => text(row.articleCode),
    reason: discrepancyReason,
    scannedTrip: (row) => n(row.dispatchNumber || null),
    expectedTrip: (row) => n(row.expectedDispatchNumber || null),
    kg: (row) => n(row.weightKg),
  }
);

export type DispatchTripRow = Report["comparison"]["trips"][number];
const tripFields = ["trip", "status", "bales", "kg"] as const;
export const dispatchReportTripColumns = defineLoadedTableColumns<DispatchTripRow, (typeof tripFields)[number]>(
  tripFields,
  { trip: "Trip number", status: "Status", bales: "Verified Bales", kg: "Verified KG" },
  { trip: "number", status: "text", bales: "number", kg: "number" },
  {
    trip: (row) => n(row.dispatchNumber),
    status: (row) => text(row.status),
    bales: (row) => n(row.scannedBales),
    kg: (row) => n(row.scannedWeightKg),
  }
);
