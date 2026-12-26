import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { ProductionComparisonModel } from "./useProductionComparisonModel";
import type { MergedRow } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const numeric = (value: number) => (Number.isFinite(value) ? String(value) : null);
const blank = (value: string) => (value && value !== "—" ? value : null);
type SupplierRow = ProductionComparisonModel["supplierSummary"][number];
type DayRow = ProductionComparisonModel["dailyBreakdown"][number];

function useScope(m: ProductionComparisonModel) {
  const { selectedCompany } = useCompany();
  return JSON.stringify([
    selectedCompany?.id,
    selectedCompany?.role,
    m.rangeA,
    m.rangeB,
    m.filterCategories,
    m.filterGrades,
    m.filterProduct,
    m.filterWorkers,
    m.filterSuppliers,
    m.costsHidden,
  ]);
}

export function useProductionArticleColumnRules(m: ProductionComparisonModel) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const scope = useScope(m);
  const columns = defineLoadedTableColumns(
    ["product", "arabic", "category", "grade", "workers", "aQty", "bQty", "qtyDiff", "aKg", "bKg", "kgDiff"] as const,
    {
      product: t("factory-production.product"),
      arabic: t("factory-production.productArabic"),
      category: t("factory-production.category"),
      grade: t("factory-production.grade"),
      workers: t("factory-production.workers2"),
      aQty: t("factory-production.bales6", { labelA: String(m.labelA) }),
      bQty: t("factory-production.bales7", { labelB: String(m.labelB) }),
      qtyDiff: t("factory-production.baleDifference2"),
      aKg: t("factory-production.kg14", { labelA: String(m.labelA) }),
      bKg: t("factory-production.kg15", { labelB: String(m.labelB) }),
      kgDiff: t("factory-production.kgDifference"),
    },
    {
      product: "text",
      arabic: "text",
      category: "text",
      grade: "text",
      workers: "number",
      aQty: "number",
      bQty: "number",
      qtyDiff: "number",
      aKg: "number",
      bKg: "number",
      kgDiff: "number",
    },
    {
      product: (row: MergedRow) => blank(row.productName || row.articleCode),
      arabic: (row: MergedRow) => blank(m.arabicNameByArticle.get(row.articleCode.trim().toUpperCase()) ?? ""),
      category: (row: MergedRow) => blank(row.categoryName),
      grade: (row: MergedRow) => blank(row.grade),
      workers: (row: MergedRow) => {
        const n = m.workerSummaryByArticle.get(row.articleCode)?.length ?? 0;
        return n ? String(n) : null;
      },
      aQty: (row: MergedRow) => numeric(row.aQty),
      bQty: (row: MergedRow) => numeric(row.bQty),
      qtyDiff: (row: MergedRow) => numeric(row.aQty - row.bQty),
      aKg: (row: MergedRow) => numeric(row.aKg),
      bKg: (row: MergedRow) => numeric(row.bKg),
      kgDiff: (row: MergedRow) => numeric(row.aKg - row.bKg),
    }
  );
  return useToolbarColumnRules(
    !m.isLoading && !m.fetchError ? m.filtered : [],
    columns,
    scope,
    "production-comparison-articles",
    t("factory-production.productionComparisonColumnFilt")
  );
}

export function useProductionSupplierColumnRules(m: ProductionComparisonModel) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const scope = useScope(m);
  const summaryColumns = defineLoadedTableColumns(
    ["supplier", "aKg", "bKg", "kgDiff", "change"] as const,
    {
      supplier: t("factory-production.supplier"),
      aKg: t("factory-production.kg14", { labelA: String(m.labelA) }),
      bKg: t("factory-production.kg15", { labelB: String(m.labelB) }),
      kgDiff: t("factory-production.kgDifference"),
      change: t("factory-production.change"),
    },
    { supplier: "text", aKg: "number", bKg: "number", kgDiff: "number", change: "number" },
    {
      supplier: (row: SupplierRow) => blank(row.supplier),
      aKg: (row: SupplierRow) => numeric(row.aKg),
      bKg: (row: SupplierRow) => numeric(row.bKg),
      kgDiff: (row: SupplierRow) => numeric(row.aKg - row.bKg),
      change: (row: SupplierRow) => (row.bKg > 0 ? numeric(((row.aKg - row.bKg) / row.bKg) * 100) : null),
    }
  );
  const dailyColumns = defineLoadedTableColumns(
    ["date", "period", "supplier", "kg"] as const,
    {
      date: factoryProductionText("factory-production.date"),
      period: factoryProductionText("factory-production.period"),
      supplier: factoryProductionText("factory-production.supplier"),
      kg: factoryProductionText("factory-production.kgUsed"),
    },
    { date: "date", period: "text", supplier: "text", kg: "number" },
    {
      date: (row: DayRow) => row.date.slice(0, 10) || null,
      period: (row: DayRow) => blank(row.period),
      supplier: (row: DayRow) => blank(row.supplierName),
      kg: (row: DayRow) => numeric(row.totalKg),
    }
  );
  const ready = !m.isLoading && !m.fetchError;
  return {
    summary: useToolbarColumnRules(
      ready ? m.supplierSummary : [],
      summaryColumns,
      scope,
      "production-comparison-suppliers",
      t("factory-production.supplierComparisonColumnFilter")
    ),
    daily: useToolbarColumnRules(
      ready ? m.dailyBreakdown : [],
      dailyColumns,
      scope,
      "production-comparison-daily",
      t("factory-production.dailySupplierColumnFilters")
    ),
  };
}
