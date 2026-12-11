import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { ArticleComparison } from "./FactoryLoadingDispatchComparePartsTypes";

const numeric = (n: number | null) => n === null || !Number.isFinite(n) ? null : String(n);
const result = (row: ArticleComparison) =>
  ({ MATCH: "Match", MISSING: "Missing", EXTRA: "Extra", BOTH: "Difference", UNPLANNED: "Scanned" })[row.status];

export const dispatchCompareArticleColumns = defineLoadedTableColumns(
  ["article", "pending", "scanned", "missing", "extra", "loadingKg", "scannedKg", "kgDifference", "result"] as const,
  {
    article: "Article", pending: "Pending Loading", scanned: "Scanned", missing: "Missing", extra: "Extra",
    loadingKg: "Loading KG", scannedKg: "Scanned KG", kgDifference: "KG difference", result: "Result",
  },
  {
    article: "text", pending: "number", scanned: "number", missing: "number", extra: "number",
    loadingKg: "number", scannedKg: "number", kgDifference: "number", result: "text",
  },
  {
    article: (row: ArticleComparison) => [row.articleCode, row.productName].filter(Boolean).join(" — ") || null,
    pending: (row: ArticleComparison) => numeric(row.expectedQty),
    scanned: (row: ArticleComparison) => numeric(row.scannedQty),
    missing: (row: ArticleComparison) => numeric(row.missingQty),
    extra: (row: ArticleComparison) => row.expectedQty === null ? null : numeric(row.extraQty),
    loadingKg: (row: ArticleComparison) => numeric(row.expectedWeightKg),
    scannedKg: (row: ArticleComparison) => numeric(row.scannedWeightKg),
    kgDifference: (row: ArticleComparison) =>
      row.expectedWeightKg === null ? null : numeric(row.expectedWeightKg - row.scannedWeightKg),
    result,
  }
);
