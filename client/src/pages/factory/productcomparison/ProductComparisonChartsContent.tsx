import type { ProductRow } from "@/pages/factory/productioncomparison/types";
import type {
  Metric,
  BaleProductCatalogRow,
} from "@/pages/factory/productcomparison/ProductComparisonChartsStatHelpers";
// Extracted from ./ProductComparisonCharts.tsx
import { ArrowLeftRight, Package, Scale } from "lucide-react";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { pctChange } from "@/pages/factory/productioncomparison/utils";
import { type ProductComparisonPeriod } from "./utils";
import { localizedProductName, metricValue, productKey } from "./ProductComparisonChartsStat";
import { useProductComparisonChartsState } from "./useProductComparisonChartsState";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type ProductComparisonChartsContentProps = Pick<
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
>;

function periodChoices(copy: ProductComparisonChartsContentProps["copy"]): [ProductComparisonPeriod, string][] {
  return [
    ["day", copy.daily],
    ["month", copy.monthly],
    ["year", copy.yearly],
    ["custom", copy.custom],
  ];
}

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
}: ProductComparisonChartsContentProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="pc-toolbar flex flex-wrap items-center gap-2">
      <ToggleGroup aria-label={t("factory-production.comparisonPeriod")}>
        {periodChoices(copy).map(([value, label]) => (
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
        <ToggleGroup className="sm:ms-2" aria-label={t("factory-production.comparisonDirection")}>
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
            value: createValue({ selectedRows, metric, comparisonRows }),
            type: "number",
          },
        ]}
        footer={[copy.selectedTotal, totals.selected, totals.comparison, totals.difference, totals.change]}
        period={{ from: ranges.selected.from, to: ranges.selected.to }}
        resource="factory.production"
        className="pc-control-button"
      />

      <ToggleGroup className="sm:ms-auto" aria-label={t("factory-production.comparisonMetric")}>
        <ToggleGroupItem
          pressed={metric === "bales"}
          onClick={() => setMetric("bales")}
          data-testid="product-comparison-metric-bales"
        >
          <Package className="me-1.5 h-4 w-4" />
          {copy.bales}
        </ToggleGroupItem>
        <ToggleGroupItem
          pressed={metric === "weight"}
          onClick={() => setMetric("weight")}
          data-testid="product-comparison-metric-weight"
        >
          <Scale className="me-1.5 h-4 w-4" />
          {copy.weight}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}

function createValue({
  selectedRows,
  metric,
  comparisonRows,
}: {
  selectedRows: Map<string, ProductRow>;
  metric: Metric;
  comparisonRows: Map<string, ProductRow>;
}) {
  return (product: BaleProductCatalogRow) =>
    pctChange(
      metricValue(selectedRows.get(productKey(product)), metric),
      metricValue(comparisonRows.get(productKey(product)), metric)
    );
}
