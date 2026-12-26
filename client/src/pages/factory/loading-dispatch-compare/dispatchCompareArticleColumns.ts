import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { ArticleComparison } from "./FactoryLoadingDispatchComparePartsTypes";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

const numeric = (n: number | null) => (n === null || !Number.isFinite(n) ? null : String(n));
const result = (row: ArticleComparison) =>
  ({
    MATCH: factoryLoadingText("factory-loading.match"),
    MISSING: factoryLoadingText("factory-loading.missing"),
    EXTRA: factoryLoadingText("factory-loading.extra"),
    BOTH: factoryLoadingText("factory-loading.difference"),
    UNPLANNED: factoryLoadingText("factory-loading.scanned"),
  })[row.status];

export const dispatchCompareArticleColumns = defineLoadedTableColumns(
  ["article", "pending", "scanned", "missing", "extra", "loadingKg", "scannedKg", "kgDifference", "result"] as const,
  labelSet(
    {
      article: "factory-loading.article",
      pending: "factory-loading.pendingLoading",
      scanned: "factory-loading.scanned",
      missing: "factory-loading.missing",
      extra: "factory-loading.extra",
      loadingKg: "factory-loading.loadingKg",
      scannedKg: "factory-loading.scannedKg",
      kgDifference: "factory-loading.kgDifference",
      result: "factory-loading.result",
    },
    factoryLoadingText
  ),
  {
    article: "text",
    pending: "number",
    scanned: "number",
    missing: "number",
    extra: "number",
    loadingKg: "number",
    scannedKg: "number",
    kgDifference: "number",
    result: "text",
  },
  {
    article: (row: ArticleComparison) => [row.articleCode, row.productName].filter(Boolean).join(" — ") || null,
    pending: (row: ArticleComparison) => numeric(row.expectedQty),
    scanned: (row: ArticleComparison) => numeric(row.scannedQty),
    missing: (row: ArticleComparison) => numeric(row.missingQty),
    extra: (row: ArticleComparison) => (row.expectedQty === null ? null : numeric(row.extraQty)),
    loadingKg: (row: ArticleComparison) => numeric(row.expectedWeightKg),
    scannedKg: (row: ArticleComparison) => numeric(row.scannedWeightKg),
    kgDifference: (row: ArticleComparison) =>
      row.expectedWeightKg === null ? null : numeric(row.expectedWeightKg - row.scannedWeightKg),
    result,
  }
);
