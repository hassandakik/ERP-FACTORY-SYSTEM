import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PageHeader } from "@/components/PageHeader";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { ErrorState } from "@/components/ui/page-state";
import { BarChart3, Loader2 } from "lucide-react";
import { MONTH_NAMES, PERIODS, useNetProfitReportState, type Period } from "./useNetProfitReportState";
import { NetProfitReportContent } from "./NetProfitReportContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";
import { type Dispatch, type SetStateAction } from "react";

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
      <div className="shrink-0 space-y-3 sm:px-6 sm:pt-4">
        <PageHeader
          title={t("net-profit-report.netProfitReport")}
          icon={<BarChart3 className="h-5 w-5" />}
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
                <>
                  <Select value={String(specificMonth)} onValueChange={(v) => setSpecificMonth(Number(v))}>
                    <SelectTrigger className="w-36" data-testid="select-month">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_NAMES.map((name, i) => (
                        <SelectItem key={i + 1} value={String(i + 1)} data-testid={`option-month-${i + 1}`}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={String(specificYear)} onValueChange={(v) => setSpecificYear(Number(v))}>
                    <SelectTrigger className="w-28" data-testid="select-year">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={String(y)} data-testid={`option-year-${y}`}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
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
      <div className="flex-1 overflow-y-auto space-y-6 sm:p-6">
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
            periodLabel={periodLabel}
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

function SelectPeriodSection({ period, setPeriod }: { period: string; setPeriod: Dispatch<SetStateAction<Period>> }) {
  return (
    <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
      <SelectTrigger className="w-36" data-testid="select-period">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PERIODS.map((p) => (
          <SelectItem key={p.value} value={p.value} data-testid={`option-period-${p.value}`}>
            {p.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
