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
