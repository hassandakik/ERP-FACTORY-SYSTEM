import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import {
  METRICS,
  useStockInSalesReportComparisonState,
  type ComparisonRow,
  type ItemComparisonRow,
} from "./useStockInSalesReportComparisonState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog, stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";

type ComparisonState = ReturnType<typeof useStockInSalesReportComparisonState>;

/** Excel export of the overall, period and item comparisons, with the values formatted as the tables show them. */
export function StockInSalesReportComparisonExport({
  data,
  formatPeriod,
  itemMetric,
  period,
  selectedItemMetric,
  sideALabel,
  sideBLabel,
  summary,
}: Pick<
  ComparisonState,
  | "data"
  | "formatMetric"
  | "formatPeriod"
  | "itemMetric"
  | "period"
  | "selectedItemMetric"
  | "sideALabel"
  | "sideBLabel"
  | "summary"
>) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  const projection = useUsdReportProjection();
  if (!data) return null;
  // Preserve numeric cells and identify the unit separately for mixed measures.
  const numericMetric = (kind: "qty" | "money" | "rate", value: number) =>
    kind === "qty" ? value : projection.amount(value);
  const unit = (kind: "qty" | "money" | "rate") =>
    kind === "qty" ? t("stock-in-sales-report.qty") : projection.currencyCode;
  return (
    <RowsExportMenu
      title={t("stock-in-sales-report.stockAndSalesComparison")}
      period={{ from: period.fromDate, to: period.toDate }}
      filters={[
        { label: t("stock-in-sales-report.sideA"), value: sideALabel },
        { label: t("stock-in-sales-report.sideB"), value: sideBLabel },
      ]}
      sheetName={t("stock-in-sales-report.overallComparison")}
      rows={METRICS}
      columns={[
        { header: t("stock-in-sales-report.metric"), value: (metric) => metric.label },
        { header: t("stock-in-sales-report.unit"), value: (metric) => unit(metric.kind) },
        {
          header: sideALabel,
          value: (metric) => numericMetric(metric.kind, summary.sideA[metric.key]),
          type: "number",
        },
        {
          header: sideBLabel,
          value: (metric) => numericMetric(metric.kind, summary.sideB[metric.key]),
          type: "number",
        },
        {
          header: t("stock-in-sales-report.differenceAB"),
          value: (metric) => numericMetric(metric.kind, summary.difference[metric.key]),
          type: "number",
        },
      ]}
      extraSheets={comparisonDetailSheets(
        { data, formatPeriod, itemMetric, selectedItemMetric, sideALabel, sideBLabel },
        { numericMetric, unit }
      )}
      resource="erp.inventory"
      data-testid="button-export-stock-sales-comparison"
    />
  );
}

type ComparisonFormatters = {
  numericMetric: (kind: "qty" | "money" | "rate", value: number) => number | null;
  unit: (kind: "qty" | "money" | "rate") => string;
};
function comparisonDetailSheets(
  {
    data,
    formatPeriod,
    itemMetric,
    selectedItemMetric,
    sideALabel,
    sideBLabel,
  }: Pick<ComparisonState, "formatPeriod" | "itemMetric" | "selectedItemMetric" | "sideALabel" | "sideBLabel"> & {
    data: NonNullable<ComparisonState["data"]>;
  },
  { numericMetric, unit }: ComparisonFormatters
) {
  return [
    {
      name: "Period comparison",
      rows: data.rows.flatMap((row) => METRICS.map((metric) => ({ row, metric }))),
      columns: [
        { header: stockInSalesReportText("stock-in-sales-report.period"), value: ({ row }) => formatPeriod(row) },
        { header: stockInSalesReportText("stock-in-sales-report.metric"), value: ({ metric }) => metric.label },
        { header: stockInSalesReportText("stock-in-sales-report.unit"), value: ({ metric }) => unit(metric.kind) },
        {
          header: sideALabel,
          value: ({ row, metric }) => numericMetric(metric.kind, row.sideA[metric.key]),
          type: "number",
        },
        {
          header: sideBLabel,
          value: ({ row, metric }) => numericMetric(metric.kind, row.sideB[metric.key]),
          type: "number",
        },
        {
          header: stockInSalesReportText("stock-in-sales-report.differenceAB"),
          value: ({ row, metric }) => numericMetric(metric.kind, row.difference[metric.key]),
          type: "number",
        },
      ],
    } satisfies RowsExportSheet<{ row: ComparisonRow; metric: (typeof METRICS)[number] }>,
    {
      // Every matching item, not only the page on screen.
      name: `Items - ${selectedItemMetric.label}`,
      rows: data.itemRows,
      columns: [
        { header: stockInSalesReportText("stock-in-sales-report.item"), value: (row) => row.stockItemName },
        { header: stockInSalesReportText("stock-in-sales-report.code"), value: (row) => row.stockItemCode },
        { header: stockInSalesReportText("stock-in-sales-report.stockGroup"), value: (row) => row.stockGroupName },
        { header: stockInSalesReportText("stock-in-sales-report.unit"), value: () => unit(selectedItemMetric.kind) },
        {
          header: sideALabel,
          value: (row) => numericMetric(selectedItemMetric.kind, row.sideA[itemMetric]),
          type: "number",
        },
        {
          header: sideBLabel,
          value: (row) => numericMetric(selectedItemMetric.kind, row.sideB[itemMetric]),
          type: "number",
        },
        {
          header: stockInSalesReportText("stock-in-sales-report.differenceAB"),
          value: (row) => numericMetric(selectedItemMetric.kind, row.difference[itemMetric]),
          type: "number",
        },
      ],
    } satisfies RowsExportSheet<ItemComparisonRow>,
  ];
}
