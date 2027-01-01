// Extracted from ./ProductComparisonCharts.tsx to keep that module under the source-size cap.
import { formatKg, formatDate, formatQuantity, formatNumber } from "@/lib/format";
import { type ComponentProps, memo, useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ResponsiveChartPanel, ResponsiveChartViewport } from "@/components/ui/responsive-report";
import type { ProductRow } from "@/pages/factory/productioncomparison/types";
import { pctChange } from "@/pages/factory/productioncomparison/utils";
import { type ComparisonRange, isValidComparisonRange, parseLocalIsoDate, type ProductComparisonPeriod } from "./utils";
import {
  normalizeArticle,
  type Metric,
  type BaleProductCatalogRow,
  type CategoryRow,
} from "./ProductComparisonChartsStatHelpers";
export {
  localeFor,
  type Metric,
  type BaleProductCatalogRow,
  type CategoryRow,
} from "./ProductComparisonChartsStatHelpers";

export function productKey(product: BaleProductCatalogRow): string {
  return normalizeArticle(product.articleCode || product.code);
}

export function reportMap(rows: ProductRow[] | undefined): Map<string, ProductRow> {
  const map = new Map<string, ProductRow>();
  for (const row of rows ?? []) {
    map.set(normalizeArticle(row.articleCode), row);
  }
  return map;
}

export function formatMetric(value: number, metric: Metric): string {
  return metric === "bales" ? formatNumber(value) : formatKg(value);
}

export function metricValue(row: ProductRow | undefined, metric: Metric): number {
  if (!row) return 0;
  return metric === "bales" ? row.qty : row.totalWeightKg;
}

export function localizedProductName(product: BaleProductCatalogRow, language: "en" | "ar" | "fr"): string {
  if (language === "ar" && product.nameAr?.trim()) return product.nameAr.trim();
  if (language === "fr" && product.nameFr?.trim()) return product.nameFr.trim();
  return product.name?.trim() || product.articleCode?.trim() || product.code?.trim() || String(product.id);
}

export function localizedCategoryName(category: CategoryRow, language: "en" | "ar" | "fr"): string {
  if (language === "ar" && category.nameAr?.trim()) return category.nameAr.trim();
  if (language === "fr" && category.nameFr?.trim()) return category.nameFr.trim();
  return category.name;
}

export function formatRangeLabel(range: ComparisonRange, period: ProductComparisonPeriod, locale: string): string {
  // Date inputs can briefly be empty while the user edits a custom range.
  // Never pass an invalid Date into Intl.DateTimeFormat because it throws "Invalid time value".
  if (!isValidComparisonRange(range)) return "—";

  const from = parseLocalIsoDate(range.from);
  const to = parseLocalIsoDate(range.to);
  if (period === "day") {
    return formatDate(from);
  }
  if (period === "month") {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(from);
  }
  if (period === "year") return String(from.getFullYear());
  if (range.from === range.to) return formatDate(from);
  return `${formatDate(from)} – ${formatDate(to)}`;
}

const ProductChartCard = memo(function ProductChartCard({
  product,
  selectedRow,
  comparisonRow,
  selectedLabel,
  comparisonLabel,
  metric,
  language,
  currentLabel,
  comparedLabel,
  differenceLabel,
  changeLabel,
  noProductionLabel,
  inactiveLabel,
  balesLabel,
  weightLabel,
  chartRegionLabel,
  notAvailableLabel,
}: {
  product: BaleProductCatalogRow;
  selectedRow?: ProductRow;
  comparisonRow?: ProductRow;
  selectedLabel: string;
  comparisonLabel: string;
  metric: Metric;
  language: "en" | "ar" | "fr";
  currentLabel: string;
  comparedLabel: string;
  differenceLabel: string;
  changeLabel: string;
  noProductionLabel: string;
  inactiveLabel: string;
  balesLabel: string;
  weightLabel: string;
  chartRegionLabel: string;
  notAvailableLabel: string;
}) {
  const selectedValue = metricValue(selectedRow, metric);
  const comparisonValue = metricValue(comparisonRow, metric);
  const difference = selectedValue - comparisonValue;
  const change = pctChange(selectedValue, comparisonValue);
  const localizedName = localizedProductName(product, language);
  const chartData = [
    { period: selectedLabel, value: selectedValue },
    { period: comparisonLabel, value: comparisonValue },
  ];

  return (
    <ResponsiveChartPanel
      className="min-h-[410px]"
      data-testid={`product-comparison-chart-${product.id}`}
      style={{ contentVisibility: "auto", containIntrinsicSize: "410px" }}
    >
      <div className="mb-3 flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-foreground"
            aria-hidden="true"
          >
            <Package className="h-4 w-4" />
          </span>
          <h3 className="min-w-0 wrap-break-word text-base font-bold">{localizedName}</h3>
        </div>
        {product.active === false ? (
          <Badge variant="outline" className="shrink-0">
            {inactiveLabel}
          </Badge>
        ) : null}
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div className="min-w-0 rounded-lg border border-chart-1/30 bg-chart-1/10 p-3">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2.5 w-2.5 rounded-full bg-chart-1" aria-hidden="true" />
            {currentLabel}
          </p>
          <p className="mt-1 text-base font-bold tabular-nums">{formatMetric(selectedValue, metric)}</p>
        </div>
        <div className="min-w-0 rounded-lg border border-chart-2/30 bg-chart-2/10 p-3">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2.5 w-2.5 rounded-full bg-chart-2" aria-hidden="true" />
            {comparedLabel}
          </p>
          <p className="mt-1 font-semibold tabular-nums">{formatMetric(comparisonValue, metric)}</p>
        </div>
      </div>

      <ResponsiveChartViewport label={`${chartRegionLabel}: ${localizedName}`}>
        <div className="h-[245px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 12, right: 12, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
              <XAxis dataKey="period" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval={0} />
              <YAxis
                allowDecimals={metric === "weight"}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickFormatter={(value) => formatQuantity(value, 1)}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  color: "hsl(var(--popover-foreground))",
                  borderRadius: 8,
                }}
                labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                formatter={(value) => [
                  formatMetric(Number(value), metric),
                  metric === "bales" ? balesLabel : weightLabel,
                ]}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={96}>
                <Cell fill="hsl(var(--chart-1))" />
                <Cell fill="hsl(var(--chart-2))" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ResponsiveChartViewport>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-xs" data-testid="product-comparison-chart-footer">
        <div>
          <p className="text-muted-foreground">{differenceLabel}</p>
          <p className="mt-0.5 font-semibold tabular-nums">
            {difference > 0 ? "+" : ""}
            {formatMetric(difference, metric)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">{changeLabel}</p>
          <p className="mt-0.5 font-semibold tabular-nums">
            {change === null ? notAvailableLabel : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
          </p>
        </div>
      </div>

      {selectedValue === 0 && comparisonValue === 0 ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">{noProductionLabel}</p>
      ) : null}
    </ResponsiveChartPanel>
  );
});

export function LazyProductChartCard(props: ComponentProps<typeof ProductChartCard>) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "500px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="min-h-[410px]">
      {visible ? <ProductChartCard {...props} /> : <Skeleton className="h-[410px] w-full rounded-xl" />}
    </div>
  );
}
