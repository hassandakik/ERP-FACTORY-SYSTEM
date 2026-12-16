/**
 * MiniPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useMemo, type ReactNode } from "react";
import { Boxes } from "lucide-react";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
import { ResponsiveChartPanel, ResponsiveChartViewport, ResponsiveLegendList } from "@/components/ui/responsive-report";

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
    <ResponsiveChartPanel data-testid={testId} aria-label={`${title} chart`}>
      <div className="production-premium-chart-title">
        <Boxes className="h-4 w-4" aria-hidden="true" />
        {title}
      </div>
      <div className="production-premium-chart-content grid min-w-0">
        <ResponsiveLegendList aria-label={`${title} legend`}>
          {slices.map((slice) => {
            const percentage = ((slice.value / total) * 100).toFixed(1);
            return (
              <li key={slice.name} className="production-premium-legend-row">
                <span className="h-2 w-2 shrink-0 rounded-xs" style={{ background: slice.color }} aria-hidden="true" />
                <span className="production-premium-legend-name text-xs font-medium text-foreground">{slice.name}</span>
                <span className="production-premium-legend-percentage text-xs font-semibold text-foreground tabular-nums">
                  {percentage}%
                </span>
                <span className="production-premium-legend-weight text-xs text-muted-foreground tabular-nums">
                  {Math.round(slice.value).toLocaleString()} kg
                </span>
              </li>
            );
          })}
        </ResponsiveLegendList>

        <ResponsiveChartViewport label={`${title} pie chart`} className="w-full min-w-0 max-w-[9rem]">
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
