import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { MatrixResponse } from "./FactoryMonthlyProductionMatrixCurrentMonth";
import type { useFactoryMonthlyProductionMatrixData } from "./useFactoryMonthlyProductionMatrixData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type Product = MatrixResponse["products"][number];

export function useMonthlyMatrixColumnRules({
  visibleProducts,
  months,
  monthLabel,
  mhd,
  byId,
  rowTotal,
  scope,
  ready,
  onChange,
}: {
  visibleProducts: readonly Product[];
  months: readonly string[];
  monthLabel: (month: string) => string;
  mhd: ReturnType<typeof useFactoryMonthlyProductionMatrixData>["mhd"];
  byId: (id: number, month: string) => number;
  rowTotal: (id: number) => number;
  scope: string;
  ready: boolean;
  onChange: () => void;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const fields = ["item", "code", "category", ...months, "total"];
  const labels: Record<string, string> = {
    item: t("factory-production.item"),
    code: t("factory-production.articleCode2"),
    category: t("factory-production.category"),
    total: t("factory-production.total"),
  };
  const kinds: Record<string, HeaderKind> = { item: "text", code: "text", category: "text", total: "number" };
  const values: Record<string, ColumnValues<Product, string>[string]> = {
    item: (row) => mhd.nameFor(row.articleCode, row.name),
    code: (row) => row.articleCode,
    category: (row) => row.categoryName,
    total: (row) => String(rowTotal(row.id)),
  };
  for (const month of months) {
    labels[month] = monthLabel(month);
    kinds[month] = "number";
    values[month] = (row) => String(byId(row.id, month));
  }
  // The authorized matrix response contains all products and monthly aggregates.
  // Only the displayed rows use these rules; totals and export keep their toolbar scope.
  return useToolbarColumnRules(
    ready ? visibleProducts : [],
    defineLoadedTableColumns(fields, labels, kinds, values),
    scope,
    "monthly-production-matrix",
    t("factory-production.monthlyProductionColumnFilters"),
    onChange
  );
}
