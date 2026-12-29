import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatQuantity } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import type { DailySummary } from "../salesreportlegacy/types";

const SALES = "hsl(var(--primary))";
const PROFIT = "hsl(var(--success))";

type TrendPoint = { key: string; label: string; sales: number; profit: number };

/** One point per date, oldest first; credit and cash rows of the same date are added together. */
export function salesTrendPoints(groups: DailySummary[]): TrendPoint[] {
  const points = new Map<string, TrendPoint>();
  for (const group of groups) {
    const point = points.get(group.dateKey) ?? { key: group.dateKey, label: group.displayDate, sales: 0, profit: 0 };
    point.sales += group.totalSales;
    point.profit += group.costProfit;
    points.set(group.dateKey, point);
  }
  return [...points.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Sales and profit over the chosen period. */
export function SalesReportTrend({
  groups,
  formatAmount,
}: {
  groups: DailySummary[];
  formatAmount: (amount: number) => string;
}) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const points = useMemo(() => salesTrendPoints(groups), [groups]);
  if (points.length < 2) return null;
  return (
    <figure className="min-w-0" data-testid="sales-trend" aria-label={t("sales-report.totalSales")}>
      <figcaption className="mb-2 flex gap-4 text-xs text-muted-foreground">
        <LegendItem color={SALES} label={t("sales-report.totalSales")} />
        <LegendItem color={PROFIT} label={t("sales-report.costProfit")} />
      </figcaption>
      <div className="h-56 sm:h-64" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.7} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              minTickGap={48}
              fontSize={11}
              stroke="hsl(var(--muted-foreground))"
            />
            <AmountAxis />
            <Tooltip
              formatter={(value) => formatAmount(Number(value))}
              contentStyle={{
                borderRadius: 12,
                border: "1px solid hsl(var(--border))",
                background: "hsl(var(--popover))",
                color: "hsl(var(--popover-foreground))",
                fontSize: 12,
              }}
              itemStyle={{ color: "hsl(var(--popover-foreground))" }}
            />
            <Area
              type="monotone"
              dataKey="sales"
              name={t("sales-report.totalSales")}
              stroke={SALES}
              strokeWidth={2}
              fill={SALES}
              fillOpacity={0.12}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="profit"
              name={t("sales-report.costProfit")}
              stroke={PROFIT}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** The amount scale in the display currency, as in the tooltip and the totals. */
function AmountAxis() {
  const { convertToDisplay } = useCurrencyContext();
  return (
    <YAxis
      domain={[(low: number) => Math.min(0, low), "auto"]}
      tickLine={false}
      axisLine={false}
      width="auto"
      tickCount={4}
      fontSize={11}
      stroke="hsl(var(--muted-foreground))"
      tickFormatter={(value: number) => formatQuantity(convertToDisplay(value), 0)}
    />
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}
