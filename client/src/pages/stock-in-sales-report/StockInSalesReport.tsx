import { useSearch } from "wouter";
import { Coins, GitCompare, PackageMinus, PackagePlus, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQuantity } from "@/lib/format";

import StockInSalesReportComparison from "./StockInSalesReportComparison";
import StockInSalesReportDetail from "./StockInSalesReportDetail";
import { MultiSelectFilter, SummaryPill } from "./StockInSalesReportFilters";
import { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";
import { StockInSalesReportPeriodTable } from "./StockInSalesReportPeriodTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

export default function StockInSalesReport() {
  const view = new URLSearchParams(useSearch()).get("view");
  if (view === "detail") return <StockInSalesReportDetail />;
  if (view === "comparison") return <StockInSalesReportComparison />;
  return <StockInSalesReportSummary />;
}

function StockInSalesReportSummary() {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const m = useStockInSalesReportSummaryModel();

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 p-0 sm:p-6">
      <PageHeader
        title={t("stock-in-sales-report.stockSalesReport")}
        onBack={() => m.navigate("/sales-report")}
        backButtonTestId="button-back-stock-in-sales"
        meta={
          <span>
            {tNode("stock-in-sales-report.stockAndSalesOverview", {
              value: m.selectedCompany?.name ? ` · ${m.selectedCompany.name}` : "",
            })}
          </span>
        }
      >
        <Button variant="outline" size="sm" onClick={m.openComparison} data-testid="button-stock-in-sales-compare">
          <GitCompare className="me-2 h-4 w-4" /> {t("stock-in-sales-report.compare")}
        </Button>
        <ErpReportExportMenu
          size="sm"
          className="gap-2"
          busy={m.isExporting}
          disabled={m.rows.length === 0 || m.isFetching || m.isLoading}
          options={[
            {
              id: "stock-sales-excel",
              label: t("stock-in-sales-report.exportExcel"),
              kind: "excel",
              onSelect: m.exportExcel,
            },
            { id: "stock-sales-csv", label: t("stock-in-sales-report.exportCsv"), kind: "csv", onSelect: m.exportCsv },
            {
              id: "stock-sales-print",
              label: t("stock-in-sales-report.print"),
              kind: "print",
              onSelect: () => window.print(),
            },
          ]}
        />
      </PageHeader>

      <PeriodSummaryPills m={m} />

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
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <ReportPeriodFilter
                value={m.periodFilter}
                onChange={m.setPeriodFilter}
                data-testid="period-filter-stock-in-sales-report"
              />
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

      <StockInSalesReportPeriodTable m={m} />

      <ErpReportPrintFooter
        title={t("stock-in-sales-report.stockSalesReport")}
        companyName={m.selectedCompany?.name}
        fromDate={m.periodFilter.fromDate}
        toDate={m.periodFilter.toDate}
      />
    </div>
  );
}

function PeriodSummaryPills({ m }: { m: ReturnType<typeof useStockInSalesReportSummaryModel> }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" aria-busy={m.isLoading || m.isFetching}>
      {m.isLoading ? (
        Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-14 rounded-lg" />)
      ) : (
        <>
          <SummaryPill
            label={t("stock-in-sales-report.openingStock")}
            value={formatQuantity(m.summary.openingStockQty, 0)}
            icon={PackagePlus}
            testId="text-opening-stock-qty"
          />
          <SummaryPill
            label={t("stock-in-sales-report.stockIn")}
            value={formatQuantity(m.summary.stockInQty, 0)}
            icon={PackagePlus}
            testId="text-stock-in-qty"
          />
          <SummaryPill
            label={t("stock-in-sales-report.stockInHand")}
            value={formatQuantity(m.summary.closingStockQty, 0)}
            icon={PackageMinus}
            testId="text-stock-in-hand-qty"
          />
          <SummaryPill
            label={t("stock-in-sales-report.stockValue")}
            value={m.formatRoundedAmount(m.summary.closingStockValue)}
            icon={Coins}
            testId="text-stock-in-hand-value"
          />
          <SummaryPill
            label={t("stock-in-sales-report.sales")}
            value={m.formatRoundedAmount(m.summary.totalSales)}
            icon={TrendingUp}
            testId="text-stock-in-sales-total-sales"
          />
          <SummaryPill
            label={t("stock-in-sales-report.grossProfit")}
            value={m.formatSignedRoundedAmount(m.summary.costProfit)}
            icon={m.summary.costProfit < 0 ? TrendingDown : TrendingUp}
            tone={m.profitTone}
            testId="text-stock-in-sales-profit"
          />
        </>
      )}
    </div>
  );
}
