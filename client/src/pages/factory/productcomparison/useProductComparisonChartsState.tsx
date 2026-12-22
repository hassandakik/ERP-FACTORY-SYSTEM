import { BrowseDateNavigation, BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./ProductComparisonCharts.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { AlertTriangle, CalendarDays } from "lucide-react";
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
    <Card className="pc-date-panel">
      <CardContent className="p-4 sm:p-5">
        {period === "custom" ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[
              { label: copy.periodA, value: customA, setter: setCustomA },
              { label: copy.periodB, value: customB, setter: setCustomB },
            ].map(({ label, value, setter }) => (
              <div key={label} className="space-y-2">
                <p className="text-sm font-semibold">{label}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <BrowseRangeNavigation
                    className="sm:col-span-2"
                    from={value[0]}
                    to={value[1]}
                    onChange={(from, to) => setter([from, to])}
                    scopeKey={`product-comparison:${label}`}
                    primary={label === copy.periodA}
                    navigationLabel={label}
                    showKeyboardDefault
                  >
                    <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-2">
                      <label className="space-y-1 text-xs text-muted-foreground">
                        <span>{copy.from}</span>
                        <input
                          type="date"
                          className="pc-date-input w-full rounded-lg border px-3 py-2 text-sm"
                          value={value[0]}
                          onChange={(event) => setter([event.target.value, value[1]])}
                        />
                      </label>
                      <label className="space-y-1 text-xs text-muted-foreground">
                        <span>{copy.to}</span>
                        <input
                          type="date"
                          className="pc-date-input w-full rounded-lg border px-3 py-2 text-sm"
                          value={value[1]}
                          onChange={(event) => setter([value[0], event.target.value])}
                        />
                      </label>
                    </div>
                  </BrowseRangeNavigation>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(220px,320px)_1fr] lg:items-end">
            <div className="space-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" />
                {period === "day" ? copy.day : period === "month" ? copy.month : copy.year}
              </span>
              {period === "day" ? (
                <BrowseDateNavigation value={day} onChange={setDay} scopeKey="product-comparison-day">
                  <input
                    type="date"
                    aria-label={copy.day}
                    className="pc-date-input w-full rounded-lg border px-3 py-2 text-sm"
                    value={day}
                    onChange={(event) => setDay(event.target.value)}
                    data-testid="product-comparison-anchor-day"
                  />
                </BrowseDateNavigation>
              ) : period === "month" ? (
                <BrowseDateNavigation
                  value={month}
                  onChange={setMonth}
                  scopeKey="product-comparison-month"
                  unit="month"
                >
                  <input
                    type="month"
                    aria-label={copy.month}
                    className="pc-date-input w-full rounded-lg border px-3 py-2 text-sm"
                    value={month}
                    onChange={(event) => setMonth(event.target.value)}
                    data-testid="product-comparison-anchor-month"
                  />
                </BrowseDateNavigation>
              ) : (
                <BrowseDateNavigation
                  value={year}
                  onChange={setYear}
                  scopeKey="product-comparison-year"
                  unit="year"
                  min="1900"
                  max="2200"
                >
                  <input
                    type="number"
                    aria-label={copy.year}
                    min="1900"
                    max="2200"
                    className="pc-date-input w-full rounded-lg border px-3 py-2 text-sm"
                    value={year}
                    onChange={(event) => setYear(event.target.value)}
                    data-testid="product-comparison-anchor-year"
                  />
                </BrowseDateNavigation>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="pc-period-summary rounded-xl border p-3">
                <p className="text-xs text-muted-foreground">{copy.selectedPeriod}</p>
                <p className="mt-1 text-sm font-semibold">{selectedLabel}</p>
              </div>
              <div className="pc-period-summary pc-period-summary--comparison rounded-xl border p-3">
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
