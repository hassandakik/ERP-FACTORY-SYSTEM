import type { ItemComparisonRow } from "@/pages/stock-in-sales-report/useStockInSalesReportComparisonState";
import { comparisonItemColumn } from "./comparisonItemColumn";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  stockInSalesReportCatalog,
  stockInSalesReportText,
  StockInSalesReportMessage,
} from "@/i18n/catalog/stock-in-sales-report";

const overallColumns = defineLoadedTableColumns(
  ["metric"] as const,
  {
    get metric() {
      return stockInSalesReportText("stock-in-sales-report.metric");
    },
  },
  { metric: "text" },
  { metric: (row: (typeof METRICS)[number]) => row.label }
);
const periodColumns = defineLoadedTableColumns(
  ["period", "metric"] as const,
  {
    get period() {
      return stockInSalesReportText("stock-in-sales-report.period");
    },
    get metric() {
      return stockInSalesReportText("stock-in-sales-report.metric");
    },
  },
  { period: "text", metric: "text" },
  { period: (line: PeriodLine) => line.row.periodKey, metric: (line: PeriodLine) => line.metric.label }
);

const GROUP_COLUMN: DataTableColumn<ItemComparisonRow> = {
  id: "group",
  get header() {
    return stockInSalesReportText("stock-in-sales-report.stockGroup");
  },
  className: "text-muted-foreground",
  cell: (row) => row.stockGroupName,
};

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
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const ready = !!data && !isLoading && !isFetching;
  const periodReady = ready && data.rowCount === data.rows.length;
  const periodLines = (data?.rows ?? []).flatMap((row) =>
    METRICS.map((metric, metricIndex) => ({ row, metric, metricIndex }))
  );
  const { overallRules, periodRules } = useComparisonRules(ready, periodReady, filterScope, periodLines);
  const renderPeriodLine = () => (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{t("stock-in-sales-report.periodComparison")}</h2>
          <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.eachPeriodShowsSide")}</p>
        </div>
        {data && (
          <p className="text-xs text-muted-foreground">
            {tNode("stock-in-sales-report.periods", { count: Number(data.rowCount), rowCount: data.rowCount })}
          </p>
        )}
      </div>
      {periodRules.controls}
      {!!data && !periodReady && !isLoading && !isFetching && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("stock-in-sales-report.periodFiltersRequireThe")}
        </p>
      )}
      <DataTable
        wrapperClassName="rounded-xl"
        minimumWidth="850px"
        loading={isLoading}
        emptyMessage={
          periodRules.noMatches
            ? t("stock-in-sales-report.noPeriodMetricsMatch")
            : t("stock-in-sales-report.noActivityWasFound")
        }
        columns={[
          {
            id: "period",
            header: t("stock-in-sales-report.period"),
            className: "align-top font-semibold",
            rowSpan: periodRules.active ? undefined : (line) => (line.metricIndex === 0 ? METRICS.length : 0),
            cell: (line) => formatPeriod(line.row),
          },
          {
            id: "metric",
            header: t("stock-in-sales-report.metric"),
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
  );
  return (
    <>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">{t("stock-in-sales-report.overallComparison")}</h2>
          <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.allMetricsUseThe")}</p>
        </div>
        {overallRules.controls}
        <DataTable
          wrapperClassName="rounded-xl"
          loading={isLoading}
          emptyMessage={overallRules.noMatches ? t("stock-in-sales-report.noMetricsMatchThe") : undefined}
          columns={[
            metricColumn(),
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
      {renderPeriodLine()}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t("stock-in-sales-report.itemComparison")}</h2>
            <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.chooseAnyReportMetric")}</p>
          </div>
          {renderStockInSalesReportComparisonSectionDiv(itemMetric, setItemMetric, data)}
        </div>
        {itemRules.controls}
        <div className="overflow-hidden rounded-xl border">
          <DataTable
            wrapperClassName="rounded-none border-0"
            minimumWidth="820px"
            loading={isLoading}
            emptyMessage={
              itemRules.noMatches
                ? t("stock-in-sales-report.noItemsMatchThe")
                : t("stock-in-sales-report.noMatchingStockItems")
            }
            columns={[
              comparisonItemColumn(),
              GROUP_COLUMN,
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
          <ComparisonPagination
            itemPage={itemPage}
            itemTotalPages={itemTotalPages}
            itemRules={itemRules}
            setItemPage={setItemPage}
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

function ComparisonPagination({
  itemPage,
  itemTotalPages,
  itemRules,
  setItemPage,
}: {
  itemPage: number;
  itemTotalPages: number;
  itemRules: { filteredRows: readonly unknown[] };
  setItemPage: React.Dispatch<React.SetStateAction<number>>;
}) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <PaginationBar
      page={itemPage}
      totalPages={itemTotalPages}
      total={itemRules.filteredRows.length}
      pageSize={ITEM_PAGE_SIZE}
      onPageChange={setItemPage}
      noun={t("stock-in-sales-report.items")}
    />
  );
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
          <StockInSalesReportMessage
            k="stock-in-sales-report.items2"
            params={{ count: Number(data.itemRowCount), itemRowCount: data.itemRowCount }}
          />
        </span>
      )}
    </div>
  );
}

function renderItemComparisonMetric() {
  return (
    <SelectTrigger
      className="w-52"
      aria-label={stockInSalesReportText("stock-in-sales-report.itemComparisonMetric")}
      data-testid="select-item-comparison-metric"
    >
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
  return {
    id: "difference",
    header: stockInSalesReportText("stock-in-sales-report.differenceAB"),
    align: "end",
    className: "font-semibold",
    cell,
  };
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
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  // The side values mix quantities, rates and money. Only labels and period
  // keys are eligible; never build facets over incomparable financial values.
  const overallRules = useToolbarColumnRules(
    ready ? METRICS : [],
    overallColumns,
    JSON.stringify([filterScope, ready]),
    "stock-comparison-overall",
    t("stock-in-sales-report.overallComparisonColumnFilters")
  );
  const periodRules = useToolbarColumnRules(
    periodReady ? periodLines : [],
    periodColumns,
    JSON.stringify([filterScope, periodReady]),
    "stock-comparison-period",
    t("stock-in-sales-report.periodComparisonColumnFilters")
  );
  return { overallRules, periodRules };
}

function metricColumn(): DataTableColumn<(typeof METRICS)[number]> {
  return {
    id: "metric",
    header: stockInSalesReportText("stock-in-sales-report.metric"),
    className: "font-medium",
    cell: (metric) => metric.label,
  };
}
