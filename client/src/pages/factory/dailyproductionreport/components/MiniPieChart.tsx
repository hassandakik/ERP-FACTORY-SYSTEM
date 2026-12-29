/**
 * MiniPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */

import { useMemo, type ReactNode } from "react";
import { ProductionDonutLegend } from "./ProductionDonutLegend";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
import { CHART_PANEL_CLASS, CHART_TITLE_CLASS } from "./productionLook";
import { ResponsiveChartPanel, ResponsiveChartViewport, ResponsiveLegendList } from "@/components/ui/responsive-report";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export // ── Shared mini-pie renderer used by both new charts ──────────────────────
function MiniPieChart({
  title,
  allRows,
  classifyFn,
  order,
  colors,
  testId,
  belowPie,
}: {
  title: string;
  allRows: { categoryName: string; totalWeightKg: number }[];
  classifyFn: (name: string) => string;
  order: string[];
  colors: Record<string, string>;
  testId: string;
  belowPie?: ReactNode;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const grouped = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const row of allRows) {
      const group = classifyFn(row.categoryName);
      if (group === "__skip__") continue;
      acc[group] = (acc[group] ?? 0) + row.totalWeightKg;
    }
    return acc;
  }, [allRows, classifyFn]);

  const slices = order
    .filter((group) => (grouped[group] ?? 0) > 0)
    .map((group) => ({ name: group, value: grouped[group] ?? 0, color: colors[group] ?? "#94a3b8" }));

  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (total === 0) return null;

  return (
    <ResponsiveChartPanel
      className={CHART_PANEL_CLASS}
      data-testid={testId}
      aria-label={t("factory-production.chart", { title: String(title) })}
    >
      <h3 className={CHART_TITLE_CLASS}>{title}</h3>
      <div className="production-premium-chart-content grid min-w-0 gap-4">
        <ResponsiveChartViewport
          label={t("factory-production.pieChart", { title: String(title) })}
          className="mx-auto min-h-[10.75rem] w-full min-w-0 max-w-[9rem] text-center"
        >
          <ProductionDonutPlot slices={slices} total={total} />
          {belowPie}
        </ResponsiveChartViewport>
        <ResponsiveLegendList
          className="grid-cols-1 gap-0 divide-y divide-border/50 min-[420px]:grid-cols-1"
          aria-label={t("factory-production.legend", { title: String(title) })}
        >
          <ProductionDonutLegend slices={slices} total={total} />
        </ResponsiveLegendList>
      </div>
    </ResponsiveChartPanel>
  );
}

// ─────────────────────────────────────────────
// Bale Ledger tab — types, helpers, component
// ─────────────────────────────────────────────
