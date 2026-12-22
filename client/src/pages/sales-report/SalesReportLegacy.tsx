import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";

import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

import { SalesReportFilterControls } from "../salesreportlegacy/SalesReportFilterControls";
import { useSalesReportLegacyModel } from "./SalesReportLegacyModel";
import { SalesReportGroupedTable } from "./SalesReportGroupedTable";

export default function SalesReport() {
  const sr = useSalesReportLegacyModel();

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6">
      {/* Header */}
      <PageHeader
        title="Sales Report"
        subtitle="Analyze profit and loss from POS transactions"
        meta={sr.isMultiCompanyMode ? <span>All Companies</span> : undefined}
      >
        <ErpReportExportMenu
          size="sm"
          className="gap-2"
          disabled={sr.groupedData.length === 0}
          data-testid="button-export-dropdown"
          options={[
            {
              id: "sales-excel",
              testId: "menu-export-excel",
              label: "Export Excel",
              kind: "excel",
              onSelect: sr.handleExportExcel,
            },
            {
              id: "sales-print",
              testId: "menu-export-pdf",
              label: "Print",
              kind: "print",
              onSelect: sr.handleExportPDF,
            },
          ]}
        />
      </PageHeader>

      {/* Summary Pills */}
      <div className="flex flex-wrap gap-2">
        {sr.isLoading ? (
          <>
            <Skeleton className="h-9 w-36 rounded-lg" />
            <Skeleton className="h-9 w-36 rounded-lg" />
            <Skeleton className="h-9 w-40 rounded-lg" />
            <Skeleton className="h-9 w-40 rounded-lg" />
            <Skeleton className="h-9 w-44 rounded-lg" />
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-muted-foreground text-xs">Total Sales</span>
              <span className="font-semibold font-mono text-sm" data-testid="text-total-sales">
                {sr.formatAmount(sr.totals.totalSales)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              <span className="text-muted-foreground text-xs">Cost Price</span>
              <span className="font-semibold font-mono text-sm" data-testid="text-total-cost">
                {sr.formatAmount(sr.totals.totalCost)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              {sr.displayedCostProfit >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />
              )}
              <span className="text-muted-foreground text-xs">Cost Profit</span>
              <span
                className={`font-semibold font-mono text-sm ${sr.displayedCostProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                data-testid="text-cost-profit"
                title={sr.isAllTimeReconciliationView ? sr.cogsReconciliation?.formula : undefined}
              >
                {sr.displayedCostProfit < 0 ? "-" : ""}
                {sr.formatAmount(Math.abs(sr.displayedCostProfit))}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              <span className="text-muted-foreground text-xs">Hassan's Price</span>
              <span className="font-semibold font-mono text-sm" data-testid="text-configured-cost">
                {sr.formatAmount(sr.totals.totalConfiguredCost)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              {sr.totals.configuredProfit >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />
              )}
              <span className="text-muted-foreground text-xs">Hassan's Profit</span>
              <span
                className={`font-semibold font-mono text-sm ${sr.totals.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                data-testid="text-configured-profit"
              >
                {sr.totals.configuredProfit < 0 ? "-" : ""}
                {sr.formatAmount(Math.abs(sr.totals.configuredProfit))}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Unified filter bar (phones: period + search + Filters sheet) */}
      <ErpMobileFilters
        label="Sales report filters"
        primary={
          <NavigablePeriodFilter
            scopeKey={JSON.stringify([
              "sales-report",
              sr.selectedCompany?.id,
              sr.isMultiCompanyMode,
              sr.selectedCompanies,
            ])}
            value={sr.periodFilter}
            onChange={sr.setPeriodFilter}
            data-testid="period-filter-sales-report"
          />
        }
        quick={
          <SearchField
            placeholder="Search..."
            value={sr.searchTerm}
            onValueChange={sr.setSearchTerm}
            data-testid="input-search"
          />
        }
        activeCount={sr.salesReportActiveFilterCount}
        onClear={sr.handleClearFilters}
        canClear={sr.salesReportActiveFilterCount > 0 || !!sr.searchTerm}
        data-testid="sales-report-filters"
      >
        {(layout) =>
          layout === "sheet" ? (
            <div className="grid gap-3">
              <SalesReportFilterControls {...sr.salesReportFilterControls} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {/* Date period */}
              <NavigablePeriodFilter
                scopeKey={JSON.stringify([
                  "sales-report",
                  sr.selectedCompany?.id,
                  sr.isMultiCompanyMode,
                  sr.selectedCompanies,
                ])}
                value={sr.periodFilter}
                onChange={sr.setPeriodFilter}
                data-testid="period-filter-sales-report"
              />

              <SalesReportFilterControls {...sr.salesReportFilterControls} showSeparator />

              {/* Search */}
              <SearchField
                placeholder="Search..."
                value={sr.searchTerm}
                onValueChange={sr.setSearchTerm}
                wrapperClassName="w-40"
                className="h-9"
                data-testid="input-search"
              />

              {/* Clear — only when filters are active */}
              {(sr.searchTerm ||
                sr.selectedLocations.length > 0 ||
                sr.selectedStockGroups.length > 0 ||
                sr.profitFilter !== "all") && (
                <Button variant="ghost" size="sm" onClick={sr.handleClearFilters} data-testid="button-clear-filters">
                  Clear
                </Button>
              )}
            </div>
          )
        }
      </ErpMobileFilters>

      {/* Data Table */}
      <SalesReportGroupedTable sr={sr} />

      <ErpReportPrintFooter
        title="Sales Report"
        companyName={sr.isMultiCompanyMode ? "Selected companies" : sr.selectedCompany?.name}
        fromDate={sr.periodFilter.fromDate}
        toDate={sr.periodFilter.toDate}
      />
      {/* Print Styles */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .container * {
            visibility: visible;
          }
          .container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          button {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
