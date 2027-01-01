/**
 * MiniPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */

import { useMemo, type ReactNode } from "react";
import { Boxes } from "lucide-react";
import { ProductionDonutLegend } from "./ProductionDonutLegend";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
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
    <ResponsiveChartPanel data-testid={testId} aria-label={t("factory-production.chart", { title: String(title) })}>
      <div className="mb-2 grid min-h-8 grid-cols-[auto_1fr] items-center gap-2 text-xs font-extrabold uppercase tracking-wide">
        <Boxes className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {title}
      </div>
      <div className="production-premium-chart-content grid min-w-0 grid-cols-1 items-start gap-3 min-[420px]:grid-cols-[minmax(0,1fr)_7rem]">
        <ResponsiveLegendList
          className="gap-1 min-[420px]:grid-cols-1"
          aria-label={t("factory-production.legend", { title: String(title) })}
        >
          <ProductionDonutLegend slices={slices} total={total} />
        </ResponsiveLegendList>

        <ResponsiveChartViewport
          label={t("factory-production.pieChart", { title: String(title) })}
          className="w-full min-w-0"
        >
          <ProductionDonutPlot slices={slices} total={total} />
          {belowPie}
        </ResponsiveChartViewport>
      </div>
    </ResponsiveChartPanel>
  );
}

// ─────────────────────────────────────────────
// Bale Ledger tab — types, helpers, component
// ─────────────────────────────────────────────
