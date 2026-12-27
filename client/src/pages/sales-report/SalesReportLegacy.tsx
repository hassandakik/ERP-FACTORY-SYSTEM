import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";

import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import type { ReactNode } from "react";
import { Package, ShoppingCart, Tag, TrendingDown, TrendingUp } from "lucide-react";
import { StatCard } from "@/components/StatCard";

import { SalesReportFilterControls } from "../salesreportlegacy/SalesReportFilterControls";
import { useSalesReportLegacyModel, type SalesReportLegacyModel } from "./SalesReportLegacyModel";
import { SalesReportGroupedTable } from "./SalesReportGroupedTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

export default function SalesReport({ relatedReports }: { relatedReports?: ReactNode }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const sr = useSalesReportLegacyModel();

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 p-0 sm:p-6">
      {/* Header */}
      <PageHeader
        title={t("sales-report.salesReport")}
        subtitle={t("sales-report.analyzeProfitAndLoss")}
        meta={sr.isMultiCompanyMode ? <span>{t("sales-report.allCompanies")}</span> : undefined}
      >
        {relatedReports && (
          <nav aria-label={t("sales-report.relatedSalesReports")} className="flex flex-wrap items-center gap-2">
            {relatedReports}
          </nav>
        )}
        <ErpReportExportMenu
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

      <SalesReportTotals sr={sr} />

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

function signedProfit(value: number, format: (amount: number) => string) {
  return (value < 0 ? "-" : "") + format(Math.abs(value));
}

function profitTone(value: number) {
  return value >= 0 ? "success" : "destructive";
}

function SalesReportTotals({ sr }: { sr: SalesReportLegacyModel }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const { totals, displayedCostProfit, formatAmount, isLoading } = sr;
  const costFormula = sr.isAllTimeReconciliationView ? sr.cogsReconciliation?.formula : undefined;
  const profitIcon = (value: number) => (value >= 0 ? TrendingUp : TrendingDown);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <StatCard
        compact
        loading={isLoading}
        title={t("sales-report.totalSales")}
        value={<span data-testid="text-total-sales">{formatAmount(totals.totalSales)}</span>}
        icon={ShoppingCart}
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("sales-report.costPrice")}
        value={<span data-testid="text-total-cost">{formatAmount(totals.totalCost)}</span>}
        icon={Package}
        tone="default"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("sales-report.costProfit")}
        value={
          <span data-testid="text-cost-profit" title={costFormula}>
            {signedProfit(displayedCostProfit, formatAmount)}
          </span>
        }
        icon={profitIcon(displayedCostProfit)}
        tone={profitTone(displayedCostProfit)}
        valueTone={profitTone(displayedCostProfit)}
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("sales-report.hassanSPrice")}
        value={<span data-testid="text-configured-cost">{formatAmount(totals.totalConfiguredCost)}</span>}
        icon={Tag}
        tone="default"
      />
      <StatCard
        compact
        loading={isLoading}
        title={t("sales-report.hassanSProfit")}
        value={<span data-testid="text-configured-profit">{signedProfit(totals.configuredProfit, formatAmount)}</span>}
        icon={profitIcon(totals.configuredProfit)}
        tone={profitTone(totals.configuredProfit)}
        valueTone={profitTone(totals.configuredProfit)}
      />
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
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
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
              wrapperClassName="min-w-48 flex-1"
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
