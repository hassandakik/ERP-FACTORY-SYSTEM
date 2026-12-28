import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest } from "@/lib/queryClient";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import { RefSacStockReportTable, RefSacSalesReportTable } from "./RefSacReportTables";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

type Props = {
  source: "stock-query" | "location-inventory";
  locationId?: string;
  categoryId?: string;
  customerId?: string;
  from?: string;
  to?: string;
  search?: string;
  container?: string;
  hideSellingPrice?: boolean;
};

/** Supporting figure: a plain label and number, so the headline cards above keep the attention. */
function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums wrap-break-word">{value}</dd>
    </div>
  );
}

const FIGURES_CLASS =
  "grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3 lg:grid-cols-5";

export function FactoryRefSacReportPanel(props: Props) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const companyId = selectedCompany?.id;
  const endpoint =
    props.source === "stock-query"
      ? "/api/factory/stock-query-report/ref-sacs"
      : "/api/factory/location-inventory/ref-sacs/report";
  const params = new URLSearchParams({ expectedCompanyId: String(companyId ?? "") });
  const filters = {
    locationId: props.locationId,
    categoryId: props.categoryId,
    customerId: props.customerId,
    from: props.from,
    to: props.to,
    search: props.search?.trim(),
    container: props.container,
    includeSellPrice: props.hideSellingPrice ? "0" : undefined,
  };
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const invalidDates = !!props.from && !!props.to && props.from > props.to;
  const query = useQuery<RefSacStockReport>({
    queryKey: companyQueryKey(endpoint, companyId, params.toString()),
    enabled: !!companyId && !invalidDates,
    queryFn: async () => {
      const result = (await (await apiRequest("GET", endpoint + "?" + params)).json()) as RefSacStockReport;
      if (result.companyId !== companyId) throw new Error(t("factory-stock.factoryCompanyChangedReload"));
      return result;
    },
    staleTime: 0,
  });
  const report = query.data;
  async function exportReport() {
    if (exporting || !report) return;
    setExporting(true);
    try {
      await downloadFromUrl(endpoint + "/export/excel?" + params, {
        fileName: exportFileName("factory ref sac report", "xlsx", { from: props.from, to: props.to }),
      });
    } catch (error) {
      toast({
        title: t("factory-stock.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-stock.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }
  if (!companyId) return null;
  const renderExportButton = () => (
    <section
      className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 shadow-sm"
      aria-label={t("factory-stock.independentRefSacStock")}
      data-testid="factory-ref-sac-report"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{t("factory-stock.masterBalesRefSac")}</h3>
          <p className="text-sm text-muted-foreground">{t("factory-stock.independentStockShownSeparatel")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetching || invalidDates}
            onClick={() => void query.refetch()}
          >
            {t("factory-stock.refresh")}
          </Button>
          <ExportButton
            size="sm"
            busy={exporting}
            disabled={!report || query.isFetching || query.isError || invalidDates}
            onClick={() => void exportReport()}
          />
        </div>
      </div>
      {invalidDates ? (
        <p role="alert" className="text-sm">
          {t("factory-stock.selectAValidSales")}
        </p>
      ) : query.isError ? (
        <ErrorText role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : t("factory-stock.unableToLoadThe")}
        </ErrorText>
      ) : (
        renderQueryStatus(query, report, params)
      )}
    </section>
  );
  return renderExportButton();
}
function renderQueryStatus(
  query: import("@tanstack/react-query").UseQueryResult<RefSacStockReport, Error>,
  report: RefSacStockReport | undefined,
  params: URLSearchParams
) {
  return query.isLoading ? (
    <p role="status" className="text-sm">
      <FactoryStockMessage k="factory-stock.loadingIndependentStock" />
    </p>
  ) : (
    report && (
      <>
        <MetricSection report={report} />
        <p className="text-xs text-muted-foreground">
          <FactoryStockMessage
            k="factory-stock.physicalStockRemainingMaster"
            params={{
              value: report.totals.nonUsdAvailableCount > 0 && (
                <FactoryStockMessage k="factory-stock.nonUsdSackPrices" />
              ),
            }}
          />
        </p>
        <RefSacStockReportTable key={"stock:" + params} report={report} />
        {report.salesSummary && (
          <>
            <dl className={FIGURES_CLASS}>
              <Metric
                label={factoryStockText("factory-stock.completedSalesSacks")}
                value={report.salesSummary.completedCount}
              />
              <Metric
                label={factoryStockText("factory-stock.completedSalesKg")}
                value={report.salesSummary.completedKg}
              />
              {report.priceVisible && (
                <Metric
                  label={factoryStockText("factory-stock.completedRefSacRevenue")}
                  value={"$" + report.salesSummary.completedRevenueUsd}
                />
              )}
              <Metric
                label={factoryStockText("factory-stock.reversedSaleSacks")}
                value={report.salesSummary.reversedCount}
              />
              {report.priceVisible && (
                <Metric
                  label={factoryStockText("factory-stock.salesNeedingReview")}
                  value={report.salesSummary.reviewSaleCount ?? 0}
                />
              )}
            </dl>
            <p className="text-xs text-muted-foreground">
              <FactoryStockMessage
                k="factory-stock.salesDatesFilterOriginal"
                params={{
                  salesExcludedByContainer: report.salesExcludedByContainer && (
                    <FactoryStockMessage k="factory-stock.containerFilterExcludesRef" />
                  ),
                }}
              />
            </p>
            <RefSacSalesReportTable key={"sales:" + params} report={report} />
          </>
        )}
      </>
    )
  );
}

function MetricSection({ report }: { report: NonNullable<RefSacStockReport | undefined> }) {
  const { totals } = report;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <StatCard
          compact
          title={factoryStockText("factory-stock.totalPhysicalWeight")}
          value={`${totals.physicalKg} kg`}
        />
        <StatCard
          compact
          title={factoryStockText("factory-stock.remainingMasterWeight")}
          value={`${totals.remainingKg} kg`}
        />
        <StatCard compact title={factoryStockText("factory-stock.availableRefSacs")} value={totals.availableCount} />
        <StatCard
          compact
          title={factoryStockText("factory-stock.availableSackWeight")}
          value={`${totals.availableKg} kg`}
        />
      </div>
      <dl className={FIGURES_CLASS}>
        <Metric label={factoryStockText("factory-stock.openMasters")} value={totals.openMasterCount} />
        <Metric label={factoryStockText("factory-stock.currentlySoldSacks")} value={totals.soldCount} />
        <Metric label={factoryStockText("factory-stock.currentlySoldWeight")} value={`${totals.soldKg} kg`} />
        {report.priceVisible && (
          <Metric
            label={factoryStockText("factory-stock.availableSellingValueUsd")}
            value={"$" + totals.availableSellingUsd}
          />
        )}
      </dl>
    </div>
  );
}
