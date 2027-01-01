/**
 * CategoryPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useMemo } from "react";
import { Sun } from "lucide-react";
import { ProductionDonutLegend } from "./ProductionDonutLegend";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
import { ResponsiveChartPanel, ResponsiveChartViewport, ResponsiveLegendList } from "@/components/ui/responsive-report";

import { GROUP_ORDER, PIE_COLORS, classifyCategory } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function CategoryPieChart({
  byCategory,
  wipersGarbageKg,
}: {
  byCategory: { categoryName: string; totalWeightKg: number }[];
  wipersGarbageKg: number;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const grouped = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const cat of byCategory) {
      const group = classifyCategory(cat.categoryName);
      if (group === "__skip__") continue;
      acc[group] = (acc[group] ?? 0) + cat.totalWeightKg;
    }
    if (wipersGarbageKg > 0) {
      acc["Wipers & Garbage"] = (acc["Wipers & Garbage"] ?? 0) + wipersGarbageKg;
    }
    return acc;
  }, [byCategory, wipersGarbageKg]);

  const slices = GROUP_ORDER.filter((g) => (grouped[g] ?? 0) > 0).map((g) => ({
    name: g,
    value: grouped[g] ?? 0,
    color: PIE_COLORS[GROUP_ORDER.indexOf(g) % PIE_COLORS.length],
  }));

  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (total === 0) return null;

  return (
    <ResponsiveChartPanel
      data-testid="card-category-pie"
      aria-label={t("factory-production.productionWeightByCategory")}
    >
      <div className="mb-2 grid min-h-8 grid-cols-[auto_1fr] items-center gap-2 text-xs font-extrabold uppercase tracking-wide">
        <Sun className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {t("factory-production.productionBySeason")}
      </div>
      <div className="production-premium-chart-content grid min-w-0 grid-cols-1 items-start gap-3 min-[420px]:grid-cols-[minmax(0,1fr)_7rem]">
        <ResponsiveLegendList
          className="gap-1 min-[420px]:grid-cols-1"
          aria-label={t("factory-production.categoryChartLegend")}
        >
          <ProductionDonutLegend slices={slices} total={total} />
        </ResponsiveLegendList>

        <ResponsiveChartViewport label={t("factory-production.productionCategoryPieChart")} className="w-full min-w-0">
          <ProductionDonutPlot slices={slices} total={total} />
        </ResponsiveChartViewport>
      </div>
    </ResponsiveChartPanel>
  );
}

// ── Shared mini-pie renderer used by both new charts ──────────────────────
