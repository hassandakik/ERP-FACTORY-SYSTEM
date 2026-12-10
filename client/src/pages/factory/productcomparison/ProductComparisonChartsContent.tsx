// Extracted from ./ProductComparisonCharts.tsx
import { ArrowLeftRight, Package, Scale } from "lucide-react";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { pctChange } from "@/pages/factory/productioncomparison/utils";
import { type ProductComparisonPeriod } from "./utils";
import { localizedProductName, metricValue, productKey } from "./ProductComparisonChartsStat";
import { useProductComparisonChartsState } from "./useProductComparisonChartsState";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function ProductComparisonChartsContent({
  comparisonLabel,
  comparisonRows,
  copy,
  direction,
  language,
  metric,
  period,
  ranges,
  selectedCatalogRows,
  selectedLabel,
  selectedRows,
  setDirection,
  setMetric,
  setPeriod,
  totals,
}: Pick<
  ReturnType<typeof useProductComparisonChartsState>,
  | "comparisonLabel"
  | "comparisonRows"
  | "copy"
  | "direction"
  | "language"
  | "metric"
  | "period"
  | "ranges"
  | "selectedCatalogRows"
  | "selectedLabel"
  | "selectedRows"
  | "setDirection"
  | "setMetric"
  | "setPeriod"
  | "totals"
>) {
  return (
    <div className="pc-toolbar flex flex-wrap items-center gap-2">
      <ToggleGroup aria-label="Comparison period">
        {(
          [
            ["day", copy.daily],
            ["month", copy.monthly],
            ["year", copy.yearly],
            ["custom", copy.custom],
          ] as [ProductComparisonPeriod, string][]
        ).map(([value, label]) => (
          <ToggleGroupItem
            pressed={period === value}
            key={value}
            onClick={() => setPeriod(value)}
            data-testid={`product-comparison-period-${value}`}
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {period !== "custom" ? (
        <ToggleGroup className="sm:ml-2" aria-label="Comparison direction">
          <ToggleGroupItem
            pressed={direction === "previous"}
            onClick={() => setDirection("previous")}
            data-testid="product-comparison-direction-previous"
          >
            {copy.previous}
          </ToggleGroupItem>
          <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
          <ToggleGroupItem
            pressed={direction === "next"}
            onClick={() => setDirection("next")}
            data-testid="product-comparison-direction-next"
          >
            {copy.next}
          </ToggleGroupItem>
        </ToggleGroup>
      ) : null}

      <RowsExportMenu
        title={`${copy.title} ${metric === "bales" ? copy.bales : copy.weight}`}
        sheetName={copy.title}
        rows={selectedCatalogRows}
        columns={[
          { header: copy.products, value: (product) => localizedProductName(product, language) },
          {
            header: `${copy.current}: ${selectedLabel}`,
            value: (product) => metricValue(selectedRows.get(productKey(product)), metric),
            type: "number",
          },
          {
            header: `${copy.compared}: ${comparisonLabel}`,
            value: (product) => metricValue(comparisonRows.get(productKey(product)), metric),
            type: "number",
          },
          {
            header: copy.difference,
            value: (product) =>
              metricValue(selectedRows.get(productKey(product)), metric) -
              metricValue(comparisonRows.get(productKey(product)), metric),
            type: "number",
          },
          {
            header: `${copy.change} %`,
            value: (product) =>
              pctChange(
                metricValue(selectedRows.get(productKey(product)), metric),
                metricValue(comparisonRows.get(productKey(product)), metric)
              ),
            type: "number",
          },
        ]}
        footer={[copy.selectedTotal, totals.selected, totals.comparison, totals.difference, totals.change]}
        period={{ from: ranges.selected.from, to: ranges.selected.to }}
        resource="factory.production"
        className="pc-control-button"
      />

      <ToggleGroup className="sm:ml-auto" aria-label="Comparison metric">
        <ToggleGroupItem
          pressed={metric === "bales"}
          onClick={() => setMetric("bales")}
          data-testid="product-comparison-metric-bales"
        >
          <Package className="mr-1.5 h-4 w-4" />
          {copy.bales}
        </ToggleGroupItem>
        <ToggleGroupItem
          pressed={metric === "weight"}
          onClick={() => setMetric("weight")}
          data-testid="product-comparison-metric-weight"
        >
          <Scale className="mr-1.5 h-4 w-4" />
          {copy.weight}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
