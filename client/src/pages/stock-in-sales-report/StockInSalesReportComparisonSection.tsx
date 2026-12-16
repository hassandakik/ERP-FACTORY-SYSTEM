// Extracted from ./StockInSalesReportComparison.tsx to keep that module under the source-size cap.
import type * as React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  ITEM_PAGE_SIZE,
  METRICS,
  useStockInSalesReportComparisonState,
  type MetricKey,
} from "./useStockInSalesReportComparisonState";
import { PaginationBar } from "@/components/PaginationBar";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";

const overallColumns = defineLoadedTableColumns(
  ["metric"] as const,
  { metric: "Metric" },
  { metric: "text" },
  { metric: (row: (typeof METRICS)[number]) => row.label }
);
const periodColumns = defineLoadedTableColumns(
  ["period", "metric"] as const,
  { period: "Period", metric: "Metric" },
  { period: "text", metric: "text" },
  { period: (line: PeriodLine) => line.row.periodKey, metric: (line: PeriodLine) => line.metric.label }
);

export function StockInSalesReportComparisonSection({
  data,
  formatPeriod,
  filterScope,
  isFetching,
  isLoading,
  itemMetric,
  itemPage,
  itemRules,
  itemTotalPages,
  pagedItemRows,
  renderValue,
  selectedItemMetric,
  setItemMetric,
  setItemPage,
  sideALabel,
  sideBLabel,
  summary,
}: Pick<
  ReturnType<typeof useStockInSalesReportComparisonState>,
  | "data"
  | "formatPeriod"
  | "filterScope"
  | "isFetching"
  | "isLoading"
  | "itemMetric"
  | "itemPage"
  | "itemRules"
  | "itemTotalPages"
  | "pagedItemRows"
  | "renderValue"
  | "selectedItemMetric"
  | "setItemMetric"
  | "setItemPage"
  | "sideALabel"
  | "sideBLabel"
  | "summary"
>) {
  const ready = !!data && !isLoading && !isFetching;
  const periodReady = ready && data.rowCount === data.rows.length;
  const periodLines = (data?.rows ?? []).flatMap((row) =>
    METRICS.map((metric, metricIndex) => ({ row, metric, metricIndex }))
  );
  const { overallRules, periodRules } = useComparisonRules(ready, periodReady, filterScope, periodLines);
  return (
    <>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Overall comparison</h2>
          <p className="text-xs text-muted-foreground">All metrics use the same date range and active search filter.</p>
        </div>
        {overallRules.controls}
        <DataTable
          wrapperClassName="rounded-xl"
          loading={isLoading}
          emptyMessage={overallRules.noMatches ? "No metrics match the column filters." : undefined}
          columns={[
            { id: "metric", header: "Metric", className: "font-medium", cell: (metric) => metric.label },
            sideColumn<(typeof METRICS)[number]>("a", sideALabel, (metric) =>
              renderValue(metric.key, metric.kind, summary.sideA[metric.key])
            ),
            sideColumn<(typeof METRICS)[number]>("b", sideBLabel, (metric) =>
              renderValue(metric.key, metric.kind, summary.sideB[metric.key])
            ),
            differenceColumn<(typeof METRICS)[number]>((metric) =>
              renderValue(metric.key, metric.kind, summary.difference[metric.key], true)
            ),
          ]}
          rows={ready ? overallRules.filteredRows : METRICS}
          rowKey={(metric) => metric.key}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Period comparison</h2>
            <p className="text-xs text-muted-foreground">
              Each period shows Side A, Side B, and the difference for every report metric.
            </p>
          </div>
          {data && (
            <p className="text-xs text-muted-foreground">
              {data.rowCount} period{data.rowCount === 1 ? "" : "s"}
            </p>
          )}
        </div>
        {periodRules.controls}
        {!!data && !periodReady && !isLoading && !isFetching && (
          <p role="status" className="text-xs text-muted-foreground">
            Period filters require the complete comparison.
          </p>
        )}
        <DataTable
          wrapperClassName="rounded-xl"
          minimumWidth="850px"
          loading={isLoading}
          emptyMessage={
            periodRules.noMatches
              ? "No period metrics match the column filters."
              : "No activity was found for either side with the selected filters."
          }
          columns={[
            {
              id: "period",
              header: "Period",
              className: "align-top font-semibold",
              rowSpan: periodRules.active ? undefined : (line) => (line.metricIndex === 0 ? METRICS.length : 0),
              cell: (line) => formatPeriod(line.row),
            },
            {
              id: "metric",
              header: "Metric",
              className: "font-medium text-muted-foreground",
              cell: (line) => line.metric.label,
            },
            sideColumn<PeriodLine>("a", sideALabel, ({ row, metric }) =>
              renderValue(metric.key, metric.kind, row.sideA[metric.key])
            ),
            sideColumn<PeriodLine>("b", sideBLabel, ({ row, metric }) =>
              renderValue(metric.key, metric.kind, row.sideB[metric.key])
            ),
            differenceColumn<PeriodLine>(({ row, metric }) =>
              renderValue(metric.key, metric.kind, row.difference[metric.key], true)
            ),
          ]}
          rows={periodReady ? periodRules.filteredRows : periodLines}
          rowKey={(line) => `${line.row.periodKey}-${line.metric.key}`}
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Item comparison</h2>
            <p className="text-xs text-muted-foreground">
              Choose any report metric to compare every matching stock item across the two sides.
            </p>
          </div>
          {renderStockInSalesReportComparisonSectionDiv(itemMetric, setItemMetric, data)}
        </div>
        {itemRules.controls}
        <div className="overflow-hidden rounded-xl border">
          <DataTable
            wrapperClassName="rounded-none border-0"
            minimumWidth="820px"
            loading={isLoading}
            emptyMessage={itemRules.noMatches ? "No items match the column filters." : "No matching stock items found."}
            columns={[
              comparisonItemColumn(),
              {
                id: "group",
                header: "Stock Group",
                className: "text-muted-foreground",
                cell: (row) => row.stockGroupName,
              },
              sideColumn<(typeof pagedItemRows)[number]>("a", sideALabel, (row) =>
                renderValue(itemMetric, selectedItemMetric.kind, row.sideA[itemMetric])
              ),
              sideColumn<(typeof pagedItemRows)[number]>("b", sideBLabel, (row) =>
                renderValue(itemMetric, selectedItemMetric.kind, row.sideB[itemMetric])
              ),
              differenceColumn<(typeof pagedItemRows)[number]>((row) =>
                renderValue(itemMetric, selectedItemMetric.kind, row.difference[itemMetric], true)
              ),
            ]}
            rows={pagedItemRows}
            rowKey={(row) => row.stockItemId}
          />
          <PaginationBar
            page={itemPage}
            totalPages={itemTotalPages}
            total={itemRules.filteredRows.length}
            pageSize={ITEM_PAGE_SIZE}
            onPageChange={setItemPage}
            noun="items"
          />
        </div>
      </section>
    </>
  );
}

type PeriodLine = {
  row: NonNullable<ReturnType<typeof useStockInSalesReportComparisonState>["data"]>["rows"][number];
  metric: (typeof METRICS)[number];
  metricIndex: number;
};

function comparisonItemColumn(): DataTableColumn<
  ReturnType<typeof useStockInSalesReportComparisonState>["pagedItemRows"][number]
> {
  return {
    id: "item",
    header: "Item",
    cell: (row) => (
      <>
        <div className="font-medium">{row.stockItemName}</div>
        <div className="text-xs text-muted-foreground">{row.stockItemCode}</div>
      </>
    ),
  };
}

function renderStockInSalesReportComparisonSectionDiv(
  itemMetric: MetricKey,
  setItemMetric: React.Dispatch<React.SetStateAction<MetricKey>>,
  data: ReturnType<typeof useStockInSalesReportComparisonState>["data"]
) {
  return (
    <div className="flex items-center gap-2">
      <Select value={itemMetric} onValueChange={(value) => setItemMetric(value as MetricKey)}>
        {renderItemComparisonMetric()}
        <SelectContent>
          {METRICS.map((metric) => (
            <SelectItem key={metric.key} value={metric.key}>
              {metric.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {data && (
        <span className="text-xs text-muted-foreground">
          {data.itemRowCount} item{data.itemRowCount === 1 ? "" : "s"}
        </span>
      )}
    </div>
  );
}

function renderItemComparisonMetric() {
  return (
    <SelectTrigger className="w-52" aria-label="Item comparison metric" data-testid="select-item-comparison-metric">
      <SelectValue />
    </SelectTrigger>
  );
}

function sideColumn<Row>(
  id: string,
  header: React.ReactNode,
  cell: (row: Row) => React.ReactNode
): DataTableColumn<Row> {
  return { id, header, align: "end", cell };
}

function differenceColumn<Row>(cell: (row: Row) => React.ReactNode): DataTableColumn<Row> {
  return { id: "difference", header: "Difference (A − B)", align: "end", className: "font-semibold", cell };
}

function useComparisonRules(
  ready: boolean,
  periodReady: boolean,
  filterScope: ReturnType<typeof useStockInSalesReportComparisonState>["filterScope"],
  periodLines: {
    row: NonNullable<ReturnType<typeof useStockInSalesReportComparisonState>["data"]>["rows"][number];
    metric: (typeof METRICS)[number];
    metricIndex: number;
  }[]
) {
  // The side values mix quantities, rates and money. Only labels and period
  // keys are eligible; never build facets over incomparable financial values.
  const overallRules = useToolbarColumnRules(
    ready ? METRICS : [],
    overallColumns,
    JSON.stringify([filterScope, ready]),
    "stock-comparison-overall",
    "Overall comparison column filters"
  );
  const periodRules = useToolbarColumnRules(
    periodReady ? periodLines : [],
    periodColumns,
    JSON.stringify([filterScope, periodReady]),
    "stock-comparison-period",
    "Period comparison column filters"
  );
  return { overallRules, periodRules };
}
