import { Layers3, Package, TrendingDown, TrendingUp } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { ResponsiveMetricGrid } from "@/components/ui/responsive-report";
import { formatNumber } from "@/lib/format";
import { formatMetric } from "./ProductComparisonChartsStat";
import type { useProductComparisonChartsState } from "./useProductComparisonChartsState";

type TotalsProps = Pick<
  ReturnType<typeof useProductComparisonChartsState>,
  "comparisonLabel" | "copy" | "metric" | "selectedLabel" | "totals"
> & { productCount: number };

/** The chosen products together: this period, the compared one, and what changed between them. */
export function ProductComparisonTotals({
  comparisonLabel,
  copy,
  metric,
  productCount,
  selectedLabel,
  totals,
}: TotalsProps) {
  const sign = (value: number) => (value > 0 ? "+" : "");
  const differenceTone = totals.difference < 0 ? "destructive" : totals.difference > 0 ? "success" : "primary";
  return (
    <ResponsiveMetricGrid className="xl:grid-cols-4">
      <StatCard
        filled
        title={copy.selectedProducts}
        value={formatNumber(productCount)}
        icon={Layers3}
        data-testid="product-comparison-stat-products"
      />
      <StatCard
        filled
        title={copy.selectedTotal}
        value={formatMetric(totals.selected, metric)}
        hint={selectedLabel}
        icon={Package}
        data-testid="product-comparison-stat-selected"
      />
      <StatCard
        filled
        title={copy.comparisonTotal}
        value={formatMetric(totals.comparison, metric)}
        hint={comparisonLabel}
        icon={TrendingUp}
        tone="chart-2"
        data-testid="product-comparison-stat-compared"
      />
      <StatCard
        filled
        title={copy.difference}
        value={`${sign(totals.difference)}${formatMetric(totals.difference, metric)}`}
        hint={totals.change === null ? copy.notAvailable : `${sign(totals.change)}${totals.change.toFixed(1)}%`}
        icon={totals.difference < 0 ? TrendingDown : TrendingUp}
        tone={differenceTone}
        data-testid="product-comparison-stat-difference"
      />
    </ResponsiveMetricGrid>
  );
}
