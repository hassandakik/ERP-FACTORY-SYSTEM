import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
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

function Metric({ label, value }: { label: string; value: string | number }) {
  return <StatCard compact title={label} value={value} />;
}

export function FactoryRefSacReportPanel(props: Props) {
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
      if (result.companyId !== companyId) throw new Error("Factory company changed. Reload the report.");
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
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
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
      aria-label="Independent REF SAC stock report"
      data-testid="factory-ref-sac-report"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Master Bales &amp; REF SAC Stock</h3>
          <p className="text-sm text-muted-foreground">
            Independent stock, shown separately from ordinary factory bales.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetching || invalidDates}
            onClick={() => void query.refetch()}
          >
            Refresh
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
          Select a valid sales date range.
        </p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "Unable to load the REF SAC report."}
          <ErrorHelpButton />
        </p>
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
      Loading independent stock…
    </p>
  ) : (
    report && (
      <>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Metric label="Remaining master weight" value={report.totals.remainingKg + " kg"} />
          <Metric label="Available REF SACs" value={report.totals.availableCount} />
          <Metric label="Available sack weight" value={report.totals.availableKg + " kg"} />
          <Metric label="Total physical weight" value={report.totals.physicalKg + " kg"} />
          <Metric label="Open masters" value={report.totals.openMasterCount} />
          <Metric label="Currently sold sacks" value={report.totals.soldCount} />
          <Metric label="Currently sold weight" value={report.totals.soldKg + " kg"} />
          {report.priceVisible && (
            <Metric label="Available selling value (USD)" value={"$" + report.totals.availableSellingUsd} />
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Physical stock = remaining master kg + available sack kg. Sold and voided sacks are excluded. Cost is not
          recorded; selling value is not cost.{" "}
          {report.totals.nonUsdAvailableCount > 0 && "Non-USD sack prices are excluded from the USD selling total."}
        </p>
        <RefSacStockReportTable key={"stock:" + params} report={report} />
        {report.salesSummary && (
          <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Metric label="Completed sales — sacks" value={report.salesSummary.completedCount} />
              <Metric label="Completed sales — kg" value={report.salesSummary.completedKg} />
              {report.priceVisible && (
                <Metric label="Completed REF SAC revenue (USD)" value={"$" + report.salesSummary.completedRevenueUsd} />
              )}
              <Metric label="Reversed sale sacks" value={report.salesSummary.reversedCount} />
              {report.priceVisible && (
                <Metric label="Sales needing review" value={report.salesSummary.reviewSaleCount ?? 0} />
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Sales dates filter original POS sale dates; reversals reflect current status. Only REF SAC lines
              contribute to REF SAC revenue. Whole sale, daybook and receipt amounts are reconciliation evidence, not
              extra revenue.{" "}
              {report.salesExcludedByContainer &&
                "Container filter excludes REF SAC POS sales because they have no container link."}
            </p>
            <RefSacSalesReportTable key={"sales:" + params} report={report} />
          </>
        )}
      </>
    )
  );
}
