/**
 * ERP container cost report body: column rules, then the cost summary.
 * Rules run after the period, status, company and supplier controls over the
 * complete report response; amounts are never filter options.
 */
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { ContainerReportCostSummary } from "./ContainerReportCostSummary";
import { useContainerCostReportRows } from "./useContainerCostReportRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

export function ContainerCostReport({
  containers,
  supplierIds,
  status,
  allCompanies,
  scope,
  formatAmount,
}: {
  containers: ReportContainer[];
  supplierIds: number[];
  status: string;
  allCompanies: string;
  scope: string;
  formatAmount: AnalyticsLegacyState["formatAmount"];
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const report = useContainerCostReportRows({ containers, supplierIds, status, allCompanies, scope });
  const getDate = (c: ReportContainer) => (report.dateCol === "Offload Date" ? c.offloadDate : c.importDate) || "-";
  return (
    <div className="space-y-4">
      {report.controls}
      {report.noMatches ? (
        <p className="py-8 text-center text-sm text-muted-foreground" data-testid="container-cost-report-no-matches">
          {t("analytics.noContainersMatch")}
        </p>
      ) : (
        <ContainerReportCostSummary
          formatAmount={formatAmount}
          visibleGrandTotal={report.totals.grandTotal}
          visibleOffloadingCharges={report.totals.offloadingCharges}
          visibleContainers={report.visible}
          visibleTotalCost={report.totals.totalCost}
          isAllCompanies={report.isAllCompanies}
          dateCol={report.dateCol}
          supplierGroups={report.supplierGroups}
          getDate={getDate}
          colSpan={report.isAllCompanies ? 8 : 7}
        />
      )}
    </div>
  );
}
