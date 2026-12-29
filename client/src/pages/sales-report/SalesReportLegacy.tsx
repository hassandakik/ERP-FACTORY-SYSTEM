import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";

import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";

import { SalesReportFilterControls } from "../salesreportlegacy/SalesReportFilterControls";
import { useSalesReportLegacyModel, type SalesReportLegacyModel } from "./SalesReportLegacyModel";
import { cn } from "@/lib/utils";
import { PAGE_CLASS, PHONE_BAR_CLASS, PHONE_SHEET_CLASS, TOOLBAR_CLASS } from "./salesReportStyles";
import { SalesReportOverview } from "./SalesReportOverview";
import { SalesReportGroupedTable } from "./SalesReportGroupedTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

export default function SalesReport() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const sr = useSalesReportLegacyModel();

  return (
    <div className={cn("w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6", PAGE_CLASS)}>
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

      {/* Unified filter bar (phones: period + search + Filters sheet) */}
      <SalesReportFilterBar sr={sr} />

      <SalesReportOverview sr={sr} />

      {/* Data Table */}
      <SalesReportGroupedTable sr={sr} />

      <ErpReportPrintFooter
        title={t("sales-report.salesReport")}
        companyName={sr.isMultiCompanyMode ? t("sales-report.selectedCompanies") : sr.selectedCompany?.name}
        fromDate={sr.periodFilter.fromDate}
        toDate={sr.periodFilter.toDate}
      />
      {/* Print Styles */}
      <SalesReportPrintStyles />
    </div>
  );
}

function SalesReportFilterBar({ sr }: { sr: SalesReportLegacyModel }) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <ErpMobileFilters
      label={t("sales-report.salesReportFilters")}
      primary={<SalesReportPeriodFilter sr={sr} />}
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
      className={PHONE_BAR_CLASS}
      data-testid="sales-report-filters"
    >
      {(layout) =>
        layout === "sheet" ? (
          <div className={cn("grid gap-3", PHONE_SHEET_CLASS)}>
            <SalesReportFilterControls {...sr.salesReportFilterControls} />
          </div>
        ) : (
          <div className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-2", TOOLBAR_CLASS)}>
            {/* Date period */}
            <SalesReportPeriodFilter sr={sr} />

            {/* Search takes the space the other filters leave */}
            <SearchField
              placeholder={t("sales-report.search")}
              value={sr.searchTerm}
              onValueChange={sr.setSearchTerm}
              wrapperClassName="w-auto max-w-60 flex-1 basis-24"
              className="h-9"
              data-testid="input-search"
            />

            {/* Report options move to their own row together when the page is narrow */}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <SalesReportFilterControls {...sr.salesReportFilterControls} />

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
          </div>
        )
      }
    </ErpMobileFilters>
  );
}

function SalesReportPrintStyles() {
  return (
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
  );
}

function SalesReportPeriodFilter({ sr }: { sr: SalesReportLegacyModel }) {
  return (
    <NavigablePeriodFilter
      scopeKey={JSON.stringify(["sales-report", sr.selectedCompany?.id, sr.isMultiCompanyMode, sr.selectedCompanies])}
      value={sr.periodFilter}
      onChange={sr.setPeriodFilter}
      data-testid="period-filter-sales-report"
    />
  );
}
