import { ProductComparisonAnchorDate } from "./ProductComparisonAnchorDate";
import { ProductComparisonCustomPeriods } from "./ProductComparisonCustomPeriods";
// Extracted from ./ProductComparisonCharts.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { pctChange } from "@/pages/factory/productioncomparison/utils";
import { formatRangeLabel, metricValue, reportMap, type BaleProductCatalogRow } from "./ProductComparisonChartsStat";
import { useProductComparisonFilters } from "./useProductComparisonFilters";
import { useProductComparisonReports } from "./useProductComparisonReports";
import { useProductComparisonOptions } from "./useProductComparisonOptions";

export function useProductComparisonChartsState() {
  const productComparisonFilters = useProductComparisonFilters();
  const {
    language,
    copy,
    locale,
    period,
    setPeriod,
    direction,
    setDirection,
    metric,
    setMetric,
    day,
    setDay,
    month,
    setMonth,
    year,
    setYear,
    customA,
    setCustomA,
    customB,
    setCustomB,
    selectedProducts,
    setSelectedProducts,
    selectedCategories,
    setSelectedCategories,
    selectedGrades,
    setSelectedGrades,
    categories,
    activeCatalog,
  } = productComparisonFilters;

  const productComparisonReports = useProductComparisonReports({
    period,
    customA,
    customB,
    direction,
    day,
    month,
    year,
    selectedProducts,
    copy,
  });
  const { ranges, selectedRangeValid, comparisonRangeValid, queriesEnabled, selectedReport, comparisonReport } =
    productComparisonReports;

  const productComparisonOptions = useProductComparisonOptions({
    activeCatalog,
    categories,
    language,
    locale,
    selectedProducts,
    selectedCategories,
    selectedGrades,
  });
  const { gradeOptions, categoryOptions, catalogByKey, productOptions } = productComparisonOptions;

  const selectedRows = useMemo(() => reportMap(selectedReport.data?.production.byProduct), [selectedReport.data]);
  const comparisonRows = useMemo(() => reportMap(comparisonReport.data?.production.byProduct), [comparisonReport.data]);

  const selectedLabel = formatRangeLabel(ranges.selected, period, locale);
  const comparisonLabel = formatRangeLabel(ranges.comparison, period, locale);

  const selectedCatalogRows = useMemo(
    () =>
      selectedProducts
        .map((key) => catalogByKey.get(key))
        .filter((product): product is BaleProductCatalogRow => !!product),
    [selectedProducts, catalogByKey]
  );

  const totals = useMemo(() => {
    let selected = 0;
    let comparison = 0;
    for (const key of selectedProducts) {
      selected += metricValue(selectedRows.get(key), metric);
      comparison += metricValue(comparisonRows.get(key), metric);
    }
    const difference = selected - comparison;
    return { selected, comparison, difference, change: pctChange(selected, comparison) };
  }, [selectedProducts, selectedRows, comparisonRows, metric]);

  const isLoading = queriesEnabled && (selectedReport.isFetching || comparisonReport.isFetching);
  const error = selectedReport.error || comparisonReport.error;
  const hasFilter = selectedCategories.length > 0 || selectedGrades.length > 0;
  return {
    categoryOptions,
    comparisonLabel,
    comparisonRangeValid,
    comparisonRows,
    copy,
    customA,
    customB,
    day,
    direction,
    error,
    gradeOptions,
    hasFilter,
    isLoading,
    language,
    metric,
    month,
    period,
    productOptions,
    ranges,
    selectedCatalogRows,
    selectedCategories,
    selectedGrades,
    selectedLabel,
    selectedProducts,
    selectedRangeValid,
    selectedRows,
    setCustomA,
    setCustomB,
    setDay,
    setDirection,
    setMetric,
    setMonth,
    setPeriod,
    setSelectedCategories,
    setSelectedGrades,
    setSelectedProducts,
    setYear,
    totals,
    year,
  };
}

export function ProductComparisonChartsCardSection({
  comparisonLabel,
  comparisonRangeValid,
  copy,
  customA,
  customB,
  day,
  month,
  period,
  selectedLabel,
  selectedRangeValid,
  setCustomA,
  setCustomB,
  setDay,
  setMonth,
  setYear,
  year,
}: Pick<
  ReturnType<typeof useProductComparisonChartsState>,
  | "comparisonLabel"
  | "comparisonRangeValid"
  | "copy"
  | "customA"
  | "customB"
  | "day"
  | "month"
  | "period"
  | "selectedLabel"
  | "selectedRangeValid"
  | "setCustomA"
  | "setCustomB"
  | "setDay"
  | "setMonth"
  | "setYear"
  | "year"
>) {
  return (
    <Card className="rounded-xl">
      <CardContent className="p-4 sm:p-5">
        {period === "custom" ? (
          <ProductComparisonCustomPeriods
            copy={copy}
            customA={customA}
            setCustomA={setCustomA}
            customB={customB}
            setCustomB={setCustomB}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(220px,320px)_1fr] lg:items-end">
            <ProductComparisonAnchorDate
              period={period}
              copy={copy}
              day={day}
              setDay={setDay}
              month={month}
              setMonth={setMonth}
              year={year}
              setYear={setYear}
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="min-w-0 rounded-lg border border-chart-1/30 bg-chart-1/10 p-3">
                <p className="text-xs text-muted-foreground">{copy.selectedPeriod}</p>
                <p className="mt-1 text-sm font-semibold">{selectedLabel}</p>
              </div>
              <div className="min-w-0 rounded-lg border border-chart-2/30 bg-chart-2/10 p-3">
                <p className="text-xs text-muted-foreground">{copy.comparisonPeriod}</p>
                <p className="mt-1 text-sm font-semibold">{comparisonLabel}</p>
              </div>
            </div>
          </div>
        )}

        {period === "custom" && (!selectedRangeValid || !comparisonRangeValid) ? (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{copy.invalidRange}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
