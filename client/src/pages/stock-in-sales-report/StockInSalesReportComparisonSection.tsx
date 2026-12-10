import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
// Extracted from ./StockInSalesReportComparison.tsx to keep that module under the source-size cap.
import type * as React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  ITEM_PAGE_SIZE,
  METRICS,
  useStockInSalesReportComparisonState,
  type MetricKey,
  type ItemComparisonRow,
} from "./useStockInSalesReportComparisonState";
import { PaginationBar } from "@/components/PaginationBar";

export function StockInSalesReportComparisonSection({
  data,
  formatPeriod,
  isLoading,
  itemMetric,
  itemPage,
  filterScope,
  isFetching,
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
  | "filterScope"
  | "isFetching"
  | "renderValue"
  | "selectedItemMetric"
  | "setItemMetric"
  | "setItemPage"
  | "sideALabel"
  | "sideBLabel"
  | "summary"
>) {
  const complete = !!data && !isLoading && !isFetching;
  const periodComplete = complete && data.rowCount === data.rows.length;
  const itemsComplete = complete && data.itemRowCount === data.itemRows.length;
  const overallColumns: StockReportColumn<(typeof METRICS)[number]>[] = [
    { id: "metric", label: "Metric", kind: "text", value: (r) => r.label },
    { id: "a", label: "Side A — " + sideALabel, kind: "number", value: (r) => summary.sideA[r.key] },
    { id: "b", label: "Side B — " + sideBLabel, kind: "number", value: (r) => summary.sideB[r.key] },
    { id: "difference", label: "Difference (A − B)", kind: "number", value: (r) => summary.difference[r.key] },
  ];
  const periodLines: PeriodLine[] = (data?.rows ?? []).flatMap((row) =>
    METRICS.map((metric, metricIndex) => ({ row, metric, metricIndex }))
  );
  const periodColumns: StockReportColumn<PeriodLine>[] = [
    { id: "period", label: "Period", kind: "text", value: (r) => r.row.periodKey },
    { id: "metric", label: "Metric", kind: "text", value: (r) => r.metric.label },
    { id: "a", label: "Side A — " + sideALabel, kind: "number", value: (r) => r.row.sideA[r.metric.key] },
    { id: "b", label: "Side B — " + sideBLabel, kind: "number", value: (r) => r.row.sideB[r.metric.key] },
    { id: "difference", label: "Difference (A − B)", kind: "number", value: (r) => r.row.difference[r.metric.key] },
  ];
  const itemColumns: StockReportColumn<ItemComparisonRow>[] = [
    { id: "item", label: "Item", kind: "text", value: (r) => r.stockItemName },
    { id: "code", label: "Item Code", kind: "text", value: (r) => r.stockItemCode },
    { id: "group", label: "Stock Group", kind: "text", value: (r) => r.stockGroupName },
    { id: "a", label: "Side A — " + sideALabel, kind: "number", value: (r) => r.sideA[itemMetric] },
    { id: "b", label: "Side B — " + sideBLabel, kind: "number", value: (r) => r.sideB[itemMetric] },
    { id: "difference", label: "Difference (A − B)", kind: "number", value: (r) => r.difference[itemMetric] },
  ];
  const overallMenus = useStockReportColumnMenus(complete ? METRICS : [], overallColumns,
    JSON.stringify([filterScope, complete]), "stock-comparison-overall");
  const periodMenus = useStockReportColumnMenus(periodComplete ? periodLines : [], periodColumns,
    JSON.stringify([filterScope, periodComplete]), "stock-comparison-period");
  const itemMenus = useStockReportColumnMenus(itemsComplete ? data.itemRows : [], itemColumns,
    JSON.stringify([filterScope, itemMetric, itemsComplete]), "stock-comparison-items", () => setItemPage(1));
  const visibleItems = itemsComplete ? itemMenus.filteredRows : data?.itemRows ?? [];
  const itemTotalPages = Math.max(1, Math.ceil(visibleItems.length / ITEM_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, itemPage), itemTotalPages);
  const pagedItemRows = visibleItems.slice((safePage - 1) * ITEM_PAGE_SIZE, safePage * ITEM_PAGE_SIZE);
  return (
    <>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Overall comparison</h2>
          <p className="text-xs text-muted-foreground">All metrics use the same date range and active search filter.</p>
        </div>
        {complete && <StockReportColumnControls menus={overallMenus} allSurfaces note="Values use original report units. Select comparable metrics before applying numeric rules; exports are unchanged." />}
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
          rows={complete ? overallMenus.filteredRows : METRICS}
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
        {periodComplete && <StockReportColumnControls menus={periodMenus} allSurfaces note="Values use original report units; period grouping is flattened when filters or sorting are active." />}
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
              rowSpan: periodMenus.active ? undefined : (line) => (line.metricIndex === 0 ? METRICS.length : 0),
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
          rows={periodComplete ? periodMenus.filteredRows : periodLines}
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
              <SelectTrigger className="w-52" data-testid="select-item-comparison-metric">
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
        {itemsComplete && <StockReportColumnControls menus={itemMenus} allSurfaces />}
        <div className="overflow-hidden rounded-xl border">
          <DataTable
            wrapperClassName="rounded-none border-0"
            minimumWidth="820px"
            loading={isLoading}
            emptyMessage="No matching stock items found."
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
            page={safePage}
            totalPages={itemTotalPages}
            total={visibleItems.length}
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
