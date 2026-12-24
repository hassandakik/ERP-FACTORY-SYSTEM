import type { ReportChart } from "@shared/factoryIntelligence/report";
import { useCellFormat } from "./useCellFormat";

/** Names beside their bars: long item names stay readable, which they are not under a vertical chart. */
export function RankChart({ chart }: { chart: ReportChart }) {
  const { cell } = useCellFormat();
  const [series] = chart.series;
  const amount = (row: ReportChart["rows"][number]) => Number(row[series.key] ?? 0);
  const largest = Math.max(...chart.rows.map(amount), 1);
  return (
    <ol className="space-y-2.5" aria-label={chart.title}>
      {chart.rows.map((row, index) => (
        <li key={String(row.key ?? index)} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate" title={cell(row[chart.labelKey], "text")}>
              {cell(row[chart.labelKey], "text")}
            </span>
            <span className="shrink-0 font-medium tabular-nums">{cell(row[series.key], chart.kind)}</span>
          </div>
          <div className="mt-1 h-2 rounded-sm bg-muted" aria-hidden="true">
            <div
              className="h-full rounded-sm bg-[hsl(var(--chart-1))]"
              style={{ width: `${Math.max(1, (amount(row) / largest) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
