import { codeLabel } from "@/components/CodeLabel";
import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export type DispatchArticleRow = Report["comparison"]["articles"][number];
export type DispatchBaleRow = Report["scans"][number];
const n = (value: number | null | undefined): string | null =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : null;
const text = (value?: string) => (value?.trim() ? value : null);

const articles = ["article", "expected", "verified", "missing", "extra", "kg", "result"] as const;
export const dispatchArticleColumns = defineLoadedTableColumns<DispatchArticleRow, (typeof articles)[number]>(
  articles,
  labelSet(
    {
      article: "factory-loading.articleProduct",
      expected: "factory-loading.expected2",
      verified: "factory-loading.verified",
      missing: "factory-loading.missing",
      extra: "factory-loading.extra",
      kg: "factory-loading.kg6",
      result: "factory-loading.result",
    },
    factoryLoadingText
  ),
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
    result: (a) => codeLabel(a.status),
  }
);

const bales = ["trip", "reference", "article", "product", "kg", "scanner"] as const;
export const dispatchBaleColumns = defineLoadedTableColumns<DispatchBaleRow, (typeof bales)[number]>(
  bales,
  labelSet(
    {
      trip: "factory-loading.trip",
      reference: "factory-loading.baleReference",
      article: "factory-loading.article",
      product: "factory-loading.product",
      kg: "factory-loading.kg6",
      scanner: "factory-loading.scannedBy",
    },
    factoryLoadingText
  ),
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
  ["missingBales", "factory-loading.missingBaleReferences"],
  ["unexpectedBales", "factory-loading.unexpectedScannedReferences"],
  ["crossTripBales", "factory-loading.wrongTruckAllocations"],
  ["duplicateBales", "factory-loading.duplicateScanAnomalies"],
] as const;

export function discrepancyReason(row: DispatchBaleRow) {
  return row.reason ? codeLabel(row.reason) : null;
}

export const dispatchDiscrepancyColumns = defineLoadedTableColumns<DispatchBaleRow, (typeof discrepancyFields)[number]>(
  discrepancyFields,
  labelSet(
    {
      reference: "factory-loading.baleReference",
      article: "factory-loading.article",
      reason: "factory-loading.reason2",
      scannedTrip: "factory-loading.scannedTrip",
      expectedTrip: "factory-loading.expectedTrip",
      kg: "factory-loading.kg6",
    },
    factoryLoadingText
  ),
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
  labelSet(
    {
      trip: "factory-loading.tripNumber2",
      status: "factory-loading.status",
      bales: "factory-loading.verifiedBales",
      kg: "factory-loading.verifiedKg",
    },
    factoryLoadingText
  ),
  { trip: "number", status: "text", bales: "number", kg: "number" },
  {
    trip: (row) => n(row.dispatchNumber),
    status: (row) => text(row.status),
    bales: (row) => n(row.scannedBales),
    kg: (row) => n(row.scannedWeightKg),
  }
);
