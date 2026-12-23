import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import type { ReportChart, ReportRow } from "@shared/factoryIntelligence/report";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/page-state";
import { useFormatters } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { RankChart } from "./RankChart";
import { useCellFormat } from "./useCellFormat";

/** Colours belong to the role of a series, so the same thing has the same colour on every chart. */
const SERIES_COLOR: Record<string, string> = {
  previous: "hsl(var(--muted-foreground) / 0.45)",
  target: "hsl(var(--chart-3))",
  full_kg: "hsl(var(--chart-3))",
  break_even_kg: "hsl(var(--chart-3))",
  expected: "hsl(var(--chart-3))",
  cost: "hsl(var(--chart-3))",
};
const colorOf = (key: string) => SERIES_COLOR[key] ?? "hsl(var(--chart-1))";

function ProgressRows({ chart }: { chart: ReportChart }) {
  const { cell } = useCellFormat();
  const { formatPercent } = useFormatters();
  const [actual, target] = chart.series;
  return (
    <div className="space-y-4 py-2">
      {chart.rows.map((row, index) => {
        const goal = Number(row[target?.key ?? ""] ?? 0);
        const done = Number(row[actual?.key ?? ""] ?? 0);
        const percent = goal > 0 ? (done / goal) * 100 : null;
        return (
          <div key={index} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span>
                {actual?.label}: <strong className="tabular-nums">{cell(row[actual?.key ?? ""], chart.kind)}</strong>
              </span>
              <span className="text-muted-foreground">
                {target?.label}: <span className="tabular-nums">{cell(row[target?.key ?? ""], chart.kind)}</span>
              </span>
              <strong className="tabular-nums">{percent === null ? "—" : formatPercent(percent)}</strong>
            </div>
            <Progress value={Math.min(100, Math.max(0, percent ?? 0))} aria-label={chart.title} />
          </div>
        );
      })}
    </div>
  );
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const hasData = (rows: readonly ReportRow[], chart: ReportChart) =>
  rows.some((row) => chart.series.some(({ key }) => typeof row[key] === "number" && row[key] !== 0));

type Row = ReportRow;

function singleLine({ series: [only] }: ReportChart, data: Row[], shared: ReactNode) {
  return (
    <AreaChart data={data} margin={{ top: 8, right: 8 }}>
      {shared}
      <Area
        dataKey={only.key}
        type="linear"
        stroke={colorOf(only.key)}
        strokeWidth={2}
        fill={colorOf(only.key)}
        fillOpacity={0.12}
        dot={data.length <= 31 ? { r: 3, fillOpacity: 1 } : false}
        isAnimationActive={false}
      />
    </AreaChart>
  );
}

function manyLines(chart: ReportChart, data: Row[], shared: ReactNode) {
  return (
    <LineChart data={data} margin={{ top: 8, right: 8 }}>
      {shared}
      {chart.series.map(({ key }) => (
        <Line
          key={key}
          dataKey={key}
          type="linear"
          stroke={colorOf(key)}
          strokeWidth={2}
          dot={data.length <= 31 ? { r: 3 } : false}
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  );
}

function bars(chart: ReportChart, data: Row[], shared: ReactNode) {
  return (
    <BarChart data={data} barGap={2} margin={{ top: 8, right: 8 }}>
      {shared}
      {chart.series.map(({ key }) => (
        <Bar
          key={key}
          dataKey={key}
          fill={colorOf(key)}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
          isAnimationActive={false}
        />
      ))}
    </BarChart>
  );
}

function plot(chart: ReportChart, data: ReportRow[], shared: ReactNode) {
  if (chart.type !== "line") return bars(chart, data, shared);
  return chart.series.length === 1 ? singleLine(chart, data, shared) : manyLines(chart, data, shared);
}

export function ReportChartView({ chart }: { chart: ReportChart }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const { formatNumber, formatDatePattern } = useFormatters();
  if (!hasData(chart.rows, chart))
    return <EmptyState title={t("factory.ownerIntelligence.nothingToShowForThisPeriod")} />;
  if (chart.type === "progress") return <ProgressRows chart={chart} />;
  if (chart.type === "rank") return <RankChart chart={chart} />;
  const config: ChartConfig = Object.fromEntries(
    chart.series.map(({ key, label }) => [key, { label, color: colorOf(key) }])
  );
  const data = chart.rows.map((row) => ({ ...row, [chart.labelKey]: row[chart.labelKey] ?? "" }));
  // The axis has room for the day only; the tooltip gives the full date.
  const axisLabel = (value: string) => (ISO_DAY.test(value) ? formatDatePattern(value, "d MMM") : cell(value, "text"));
  const tick = (value: number) => formatNumber(value, { maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0 });
  const largest = Math.max(
    ...chart.rows.flatMap((row) => chart.series.map(({ key }) => Math.abs(Number(row[key]) || 0)))
  );
  // Room for the longest number, so millions are not cut off.
  const axisWidth = Math.max(48, (tick(largest).length + 1) * 7 + 8);
  const shared = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey={chart.labelKey}
        tickLine={false}
        axisLine={false}
        minTickGap={12}
        tickMargin={8}
        tickFormatter={axisLabel}
      />
      <YAxis tickLine={false} axisLine={false} width={axisWidth} tickFormatter={tick} />
      <ChartTooltip
        content={
          <ChartTooltipContent
            labelFormatter={(label) => cell(String(label), "text")}
            formatter={(value, name) => (
              <span className="flex w-full justify-between gap-4">
                <span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span>
                <span className="font-medium tabular-nums">{cell(Number(value), chart.kind)}</span>
              </span>
            )}
          />
        }
      />
      {chart.series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
    </>
  );
  return (
    // Mirrored text anchors would put the axis figures on top of the marks.
    <ChartContainer dir="ltr" config={config} chartLabel={chart.title} className="aspect-auto! h-72!">
      {plot(chart, data, shared)}
    </ChartContainer>
  );
}
