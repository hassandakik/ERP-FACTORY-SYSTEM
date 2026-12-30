/**
 * CategoryPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useMemo } from "react";
import { ProductionDonutLegend } from "./ProductionDonutLegend";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
import { CHART_PANEL_CLASS, CHART_TITLE_CLASS } from "./productionLook";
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
      className={CHART_PANEL_CLASS}
      data-testid="card-category-pie"
      aria-label={t("factory-production.productionWeightByCategory")}
    >
      <h3 className={CHART_TITLE_CLASS}>{t("factory-production.productionBySeason")}</h3>
      <div className="production-premium-chart-content grid min-w-0 gap-4">
        <ResponsiveChartViewport
          label={t("factory-production.productionCategoryPieChart")}
          className="mx-auto min-h-[10.75rem] w-full min-w-0 max-w-[9rem] text-center"
        >
          <ProductionDonutPlot slices={slices} total={total} />
        </ResponsiveChartViewport>
        <ResponsiveLegendList
          className="grid-cols-1 gap-0 divide-y divide-border/50 min-[420px]:grid-cols-1"
          aria-label={t("factory-production.categoryChartLegend")}
        >
          <ProductionDonutLegend slices={slices} total={total} />
        </ResponsiveLegendList>
      </div>
    </ResponsiveChartPanel>
  );
}

// ── Shared mini-pie renderer used by both new charts ──────────────────────
