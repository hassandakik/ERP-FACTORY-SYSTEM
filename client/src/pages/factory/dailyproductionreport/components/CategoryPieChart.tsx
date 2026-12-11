/**
 * CategoryPieChart — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useMemo } from "react";
import { Sun } from "lucide-react";
import { ProductionDonutPlot } from "./ProductionDonutPlot";
import { ResponsiveChartPanel, ResponsiveChartViewport, ResponsiveLegendList } from "@/components/ui/responsive-report";

import { GROUP_ORDER, PIE_COLORS, classifyCategory } from "../utils";

export function CategoryPieChart({
  byCategory,
  wipersGarbageKg,
}: {
  byCategory: { categoryName: string; totalWeightKg: number }[];
  wipersGarbageKg: number;
}) {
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
    <ResponsiveChartPanel data-testid="card-category-pie" aria-label="Production weight by category">
      <div className="production-premium-chart-title"><Sun className="h-4 w-4" aria-hidden="true" />Production by Season</div>
      <div className="production-premium-chart-content grid min-w-0">
        <ResponsiveLegendList aria-label="Category chart legend">
          {slices.map((slice) => {
            const percentage = ((slice.value / total) * 100).toFixed(1);
            return (
              <li key={slice.name} className="production-premium-legend-row">
                <span
                  className="h-2 w-2 shrink-0 rounded-xs"
                  style={{ background: slice.color }}
                  aria-hidden="true"
                />
                <span className="production-premium-legend-name text-xs font-medium text-foreground">{slice.name}</span>
                <span className="production-premium-legend-percentage text-xs font-semibold text-foreground tabular-nums">{percentage}%</span>
                <span className="production-premium-legend-weight text-xs text-muted-foreground tabular-nums">{Math.round(slice.value).toLocaleString()} kg</span>
              </li>
            );
          })}
        </ResponsiveLegendList>

        <ResponsiveChartViewport label="Production category pie chart" className="w-full min-w-0 max-w-[9rem]">
          <ProductionDonutPlot slices={slices} total={total} />
        </ResponsiveChartViewport>
      </div>
    </ResponsiveChartPanel>
  );
}

// ── Shared mini-pie renderer used by both new charts ──────────────────────
