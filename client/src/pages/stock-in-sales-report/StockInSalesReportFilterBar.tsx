import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { SearchField } from "@/components/ui/search-field";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { MultiSelectFilter } from "./StockInSalesReportFilters";
import type { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";

type SummaryModel = ReturnType<typeof useStockInSalesReportSummaryModel>;

/** Period, location, group and item filters of the summary; a sheet on phones. */
export function StockInSalesReportFilterBar({ m }: { m: SummaryModel }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <ErpMobileFilters
      label={t("stock-in-sales-report.stockInAndSales")}
      className="print:hidden"
      primary={
        <ReportPeriodFilter
          value={m.periodFilter}
          onChange={m.setPeriodFilter}
          data-testid="period-filter-stock-in-sales-report"
        />
      }
      quick={
        <SearchField
          placeholder={t("stock-in-sales-report.searchItems")}
          value={m.searchTerm}
          onValueChange={m.setSearchTerm}
        />
      }
      activeCount={m.stockInSalesActiveFilterCount}
      onClear={m.clearFilters}
      canClear={m.stockInSalesActiveFilterCount > 0 || !!m.searchTerm || m.periodFilter.preset !== "this_year"}
      data-testid="stock-in-sales-filters"
    >
      {(layout) =>
        layout === "sheet" ? (
          <div className="grid gap-3">
            <ScopeFilters m={m} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <ReportPeriodFilter
              value={m.periodFilter}
              onChange={m.setPeriodFilter}
              data-testid="period-filter-stock-in-sales-report"
            />
            <ScopeFilters m={m} />
            <SearchField
              placeholder={t("stock-in-sales-report.searchItems")}
              value={m.searchTerm}
              onValueChange={m.setSearchTerm}
              wrapperClassName="w-48"
              className="h-9"
            />
            <Button variant="ghost" size="sm" onClick={m.clearFilters}>
              {t("stock-in-sales-report.clear")}
            </Button>
            {m.isFetching && !m.isLoading && (
              <RefreshCw
                className="h-4 w-4 animate-spin text-muted-foreground"
                aria-label={t("stock-in-sales-report.refreshing")}
              />
            )}
          </div>
        )
      }
    </ErpMobileFilters>
  );
}

function ScopeFilters({ m }: { m: SummaryModel }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <>
      <MultiSelectFilter
        label={t("stock-in-sales-report.locations")}
        kind="location"
        items={m.sortedLocations}
        selectedIds={m.selectedLocations}
        onChange={m.setSelectedLocations}
        testId="button-stock-in-sales-location-filter"
      />
      <MultiSelectFilter
        label={t("stock-in-sales-report.groups2")}
        kind="group"
        items={m.sortedStockGroups}
        selectedIds={m.selectedStockGroups}
        onChange={m.setSelectedStockGroups}
        testId="button-stock-in-sales-group-filter"
      />
    </>
  );
}
