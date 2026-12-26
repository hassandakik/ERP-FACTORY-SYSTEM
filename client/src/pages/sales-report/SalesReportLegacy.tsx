import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";

import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

import { SalesReportFilterControls } from "../salesreportlegacy/SalesReportFilterControls";
import { useSalesReportLegacyModel, type SalesReportLegacyModel } from "./SalesReportLegacyModel";
import { SalesReportGroupedTable } from "./SalesReportGroupedTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

export default function SalesReport() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const sr = useSalesReportLegacyModel();

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6">
      {/* Header */}
      <PageHeader
        title={t("sales-report.salesReport")}
        subtitle={t("sales-report.analyzeProfitAndLoss")}
        meta={sr.isMultiCompanyMode ? <span>{t("sales-report.allCompanies")}</span> : undefined}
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
              label: t("sales-report.exportExcel"),
              kind: "excel",
              onSelect: sr.handleExportExcel,
            },
            {
              id: "sales-print",
              testId: "menu-export-pdf",
              label: t("sales-report.print"),
              kind: "print",
              onSelect: sr.handleExportPDF,
            },
          ]}
        />
      </PageHeader>

      {/* Summary Pills */}
      <SalesReportSummaryPills sr={sr} />

      {/* Unified filter bar (phones: period + search + Filters sheet) */}
      <SalesReportFilterBar sr={sr} />

      {/* Data Table */}
      <SalesReportGroupedTable sr={sr} />

      <ErpReportPrintFooter
        title={t("sales-report.salesReport")}
        companyName={sr.isMultiCompanyMode ? t("sales-report.selectedCompanies") : sr.selectedCompany?.name}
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

function ProfitIndicator({ value }: { value: number }) {
  return value >= 0 ? (
    <TrendingUp className="h-3.5 w-3.5 text-success-soft-foreground" />
  ) : (
    <TrendingDown className="h-3.5 w-3.5 text-destructive-soft-foreground" />
  );
}

function signedProfit(value: number, format: (amount: number) => string) {
  return (value < 0 ? "-" : "") + format(Math.abs(value));
}

function SalesReportSummaryPills({ sr }: { sr: SalesReportLegacyModel }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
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
            <span className="text-muted-foreground text-xs">{t("sales-report.totalSales")}</span>
            <span className="font-semibold font-mono text-sm" data-testid="text-total-sales">
              {sr.formatAmount(sr.totals.totalSales)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
            <span className="text-muted-foreground text-xs">{t("sales-report.costPrice")}</span>
            <span className="font-semibold font-mono text-sm" data-testid="text-total-cost">
              {sr.formatAmount(sr.totals.totalCost)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
            <ProfitIndicator value={sr.displayedCostProfit} />
            <span className="text-muted-foreground text-xs">{t("sales-report.costProfit")}</span>
            <span
              className={`font-semibold font-mono text-sm ${sr.displayedCostProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
              data-testid="text-cost-profit"
              title={sr.isAllTimeReconciliationView ? sr.cogsReconciliation?.formula : undefined}
            >
              {signedProfit(sr.displayedCostProfit, sr.formatAmount)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
            <span className="text-muted-foreground text-xs">{t("sales-report.hassanSPrice")}</span>
            <span className="font-semibold font-mono text-sm" data-testid="text-configured-cost">
              {sr.formatAmount(sr.totals.totalConfiguredCost)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
            <ProfitIndicator value={sr.totals.configuredProfit} />
            <span className="text-muted-foreground text-xs">{t("sales-report.hassanSProfit")}</span>
            <span
              className={`font-semibold font-mono text-sm ${sr.totals.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
              data-testid="text-configured-profit"
            >
              {signedProfit(sr.totals.configuredProfit, sr.formatAmount)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function SalesReportFilterBar({ sr }: { sr: SalesReportLegacyModel }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <ErpMobileFilters
      label={t("sales-report.salesReportFilters")}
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
          placeholder={t("sales-report.search")}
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
              placeholder={t("sales-report.search")}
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
                {t("sales-report.clear")}
              </Button>
            )}
          </div>
        )
      }
    </ErpMobileFilters>
  );
}
