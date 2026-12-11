import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { ProductionComparisonModel } from "./useProductionComparisonModel";
import type { MergedRow } from "./types";

const numeric = (value: number) => Number.isFinite(value) ? String(value) : null;
const blank = (value: string) => value && value !== "—" ? value : null;
type SupplierRow = ProductionComparisonModel["supplierSummary"][number];
type DayRow = ProductionComparisonModel["dailyBreakdown"][number];

function useScope(m: ProductionComparisonModel) {
  const { selectedCompany } = useCompany();
  return JSON.stringify([selectedCompany?.id, selectedCompany?.role, m.rangeA, m.rangeB,
    m.filterCategories, m.filterGrades, m.filterProduct, m.filterWorkers, m.filterSuppliers, m.costsHidden]);
}

export function useProductionArticleColumnRules(m: ProductionComparisonModel) {
  const scope = useScope(m);
  const columns = defineLoadedTableColumns(
    ["product", "arabic", "category", "grade", "workers", "aQty", "bQty", "qtyDiff", "aKg", "bKg", "kgDiff"] as const,
    { product: "Product", arabic: "Product (Arabic)", category: "Category", grade: "Grade", workers: "Workers",
      aQty: m.labelA + " — Bales", bQty: m.labelB + " — Bales", qtyDiff: "Bale difference",
      aKg: m.labelA + " — KG", bKg: m.labelB + " — KG", kgDiff: "KG difference" },
    { product: "text", arabic: "text", category: "text", grade: "text", workers: "number",
      aQty: "number", bQty: "number", qtyDiff: "number", aKg: "number", bKg: "number", kgDiff: "number" },
    {
      product: (row: MergedRow) => blank(row.productName || row.articleCode),
      arabic: (row: MergedRow) => blank(m.arabicNameByArticle.get(row.articleCode.trim().toUpperCase()) ?? ""),
      category: (row: MergedRow) => blank(row.categoryName),
      grade: (row: MergedRow) => blank(row.grade),
      workers: (row: MergedRow) => { const n = m.workerSummaryByArticle.get(row.articleCode)?.length ?? 0; return n ? String(n) : null; },
      aQty: (row: MergedRow) => numeric(row.aQty),
      bQty: (row: MergedRow) => numeric(row.bQty),
      qtyDiff: (row: MergedRow) => numeric(row.aQty - row.bQty),
      aKg: (row: MergedRow) => numeric(row.aKg),
      bKg: (row: MergedRow) => numeric(row.bKg),
      kgDiff: (row: MergedRow) => numeric(row.aKg - row.bKg),
    }
  );
  return useToolbarColumnRules(!m.isLoading && !m.fetchError ? m.filtered : [], columns, scope, "production-comparison-articles", "Production comparison column filters");
}

export function useProductionSupplierColumnRules(m: ProductionComparisonModel) {
  const scope = useScope(m);
  const summaryColumns = defineLoadedTableColumns(
    ["supplier", "aKg", "bKg", "kgDiff", "change"] as const,
    { supplier: "Supplier", aKg: m.labelA + " — KG", bKg: m.labelB + " — KG", kgDiff: "KG difference", change: "% Change" },
    { supplier: "text", aKg: "number", bKg: "number", kgDiff: "number", change: "number" },
    { supplier: (row: SupplierRow) => blank(row.supplier), aKg: (row: SupplierRow) => numeric(row.aKg),
      bKg: (row: SupplierRow) => numeric(row.bKg), kgDiff: (row: SupplierRow) => numeric(row.aKg - row.bKg),
      change: (row: SupplierRow) => row.bKg > 0 ? numeric((row.aKg - row.bKg) / row.bKg * 100) : null }
  );
  const dailyColumns = defineLoadedTableColumns(
    ["date", "period", "supplier", "kg"] as const,
    { date: "Date", period: "Period", supplier: "Supplier", kg: "kg Used" },
    { date: "date", period: "text", supplier: "text", kg: "number" },
    { date: (row: DayRow) => row.date.slice(0, 10) || null, period: (row: DayRow) => blank(row.period),
      supplier: (row: DayRow) => blank(row.supplierName), kg: (row: DayRow) => numeric(row.totalKg) }
  );
  const ready = !m.isLoading && !m.fetchError;
  return {
    summary: useToolbarColumnRules(ready ? m.supplierSummary : [], summaryColumns, scope, "production-comparison-suppliers", "Supplier comparison column filters"),
    daily: useToolbarColumnRules(ready ? m.dailyBreakdown : [], dailyColumns, scope, "production-comparison-daily", "Daily supplier column filters"),
  };
}
