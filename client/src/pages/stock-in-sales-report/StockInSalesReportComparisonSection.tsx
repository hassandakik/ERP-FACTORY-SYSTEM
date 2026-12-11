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

export function StockInSalesReportComparisonSection({
  data,
  formatPeriod,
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
  return (
    <>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Overall comparison</h2>
          <p className="text-xs text-muted-foreground">All metrics use the same date range and active search filter.</p>
        </div>
        <DataTable
          wrapperClassName="rounded-xl"
          loading={isLoading}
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
          rows={METRICS}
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
        <DataTable
          wrapperClassName="rounded-xl"
          minimumWidth="850px"
          loading={isLoading}
          emptyMessage="No activity was found for either side with the selected filters."
          columns={[
            {
              id: "period",
              header: "Period",
              className: "align-top font-semibold",
              rowSpan: (line) => (line.metricIndex === 0 ? METRICS.length : 0),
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
          rows={(data?.rows ?? []).flatMap((row) =>
            METRICS.map((metric, metricIndex) => ({ row, metric, metricIndex }))
          )}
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
          <div className="flex items-center gap-2">
            <Select value={itemMetric} onValueChange={(value) => setItemMetric(value as MetricKey)}>
              <SelectTrigger
                className="w-52"
                aria-label="Item comparison metric"
                data-testid="select-item-comparison-metric"
              >
                <SelectValue />
              </SelectTrigger>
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
        </div>
        {itemRules.controls}
        <div className="overflow-hidden rounded-xl border">
          <DataTable
            wrapperClassName="rounded-none border-0"
            minimumWidth="820px"
            loading={isLoading}
            emptyMessage={itemRules.noMatches ? "No items match the column filters." : "No matching stock items found."}
            columns={[
              {
                id: "item",
                header: "Item",
                cell: (row) => (
                  <>
                    <div className="font-medium">{row.stockItemName}</div>
                    <div className="text-xs text-muted-foreground">{row.stockItemCode}</div>
                  </>
                ),
              },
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
