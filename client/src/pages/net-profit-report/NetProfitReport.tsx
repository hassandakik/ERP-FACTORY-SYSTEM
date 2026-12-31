import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PageHeader } from "@/components/PageHeader";
import { PLAIN_HEADER_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { ErrorState } from "@/components/ui/page-state";
import { Loader2 } from "lucide-react";
import { SelectPeriodSection, SpecificMonthSelects } from "./NetProfitPeriodSelects";
import { useNetProfitReportState } from "./useNetProfitReportState";
import { NetProfitReportContent } from "./NetProfitReportContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";

export default function NetProfitReport() {
  const { t, tNode } = useModuleTranslation(netProfitReportCatalog);
  const {
    closingStock,
    customFromDate,
    customToDate,
    data,
    directExpTotal,
    directIncTotal,
    error,
    handleExport,
    indirectExpTotal,
    indirectIncTotal,
    isError,
    isExporting,
    isLoading,
    lp,
    netProfit,
    openingStock,
    period,
    periodLabel,
    purchasesTotal,
    refetch,
    rp,
    salesTotal,
    setCustomFromDate,
    setCustomToDate,
    setPeriod,
    setSpecificMonth,
    setSpecificYear,
    specificMonth,
    specificYear,
    totalExpenses,
    totalIncome,
    yearOptions,
  } = useNetProfitReportState();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className={cn("shrink-0 space-y-3 sm:px-6 sm:pt-4", PLAIN_HEADER_CLASS)}>
        <PageHeader
          title={t("net-profit-report.netProfitReport")}
          meta={<span>{tNode("net-profit-report.incomeExpensesAndNet", { periodLabel })}</span>}
        >
          <ExportButton
            onClick={() => void handleExport()}
            data-testid="button-export-excel"
            disabled={isLoading}
            busy={isExporting}
          />
        </PageHeader>
        <ErpMobileFilters
          label={t("net-profit-report.netProfitFilters")}
          className="pb-3"
          activeCount={period !== "today" ? 1 : 0}
          onClear={() => {
            setPeriod("today");
          }}
          data-testid="net-profit-filters"
        >
          {(layout) => (
            <div
              className={layout === "sheet" ? "grid gap-3" : "flex items-center gap-2 flex-wrap pb-3"}
              data-erp-filter-bar="net-profit-report"
            >
              <SelectPeriodSection period={period} setPeriod={setPeriod} />
              {period === "specific_month" && (
                <SpecificMonthSelects
                  month={specificMonth}
                  onMonthChange={setSpecificMonth}
                  year={specificYear}
                  onYearChange={setSpecificYear}
                  yearOptions={yearOptions}
                />
              )}
              {period === "custom_range" && (
                <ReportPeriodFilter
                  value={{ fromDate: customFromDate, toDate: customToDate, preset: "custom" }}
                  onChange={(v) => {
                    setCustomFromDate(v.fromDate);
                    setCustomToDate(v.toDate);
                  }}
                  data-testid="net-profit-custom-period"
                />
              )}
            </div>
          )}
        </ErpMobileFilters>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto space-y-4 sm:px-6 sm:pb-6">
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {isError && (
          <ErrorState
            title={t("net-profit-report.netProfitReportUnavailable")}
            description={error instanceof Error ? error.message : t("net-profit-report.theReportCouldNot")}
            actionLabel={t("net-profit-report.retryReport")}
            onAction={() => void refetch()}
          />
        )}

        {!isLoading && !isError && data && (
          <NetProfitReportContent
            closingStock={closingStock}
            directExpTotal={directExpTotal}
            directIncTotal={directIncTotal}
            indirectExpTotal={indirectExpTotal}
            indirectIncTotal={indirectIncTotal}
            lp={lp}
            netProfit={netProfit}
            openingStock={openingStock}
            purchasesTotal={purchasesTotal}
            rp={rp}
            salesTotal={salesTotal}
            totalExpenses={totalExpenses}
            totalIncome={totalIncome}
          />
        )}
      </div>
    </div>
  );
}
