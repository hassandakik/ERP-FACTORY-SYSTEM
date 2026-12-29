/**
 * ERP container cost report body: column rules, then the cost summary.
 * Rules run after the period, status, company and supplier controls over the
 * complete report response; amounts are never filter options.
 */
import { useCardLayout } from "@/hooks/use-card-layout";
import { MOBILE_QUERY } from "@/lib/breakpoints";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { ContainerReportCostSummary } from "./ContainerReportCostSummary";
import { useContainerCostReportRows } from "./useContainerCostReportRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

export function ContainerCostReport({
  containers,
  supplierKeys,
  status,
  allCompanies,
  scope,
  formatAmount,
}: {
  containers: ReportContainer[];
  supplierKeys: string[];
  status: string;
  allCompanies: string;
  scope: string;
  formatAmount: AnalyticsLegacyState["formatAmount"];
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const cardLayout = useCardLayout(MOBILE_QUERY);
  const report = useContainerCostReportRows({ containers, supplierKeys, status, allCompanies, scope });
  const getDate = (c: ReportContainer) => (report.dateCol === "Offload Date" ? c.offloadDate : c.importDate) || "-";
  return (
    <div className="space-y-4">
      <ContainerReportFilterControls report={report} cardLayout={cardLayout} />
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
          cardLayout={cardLayout}
          renderFilter={report.renderFilter}
          supplierGroups={report.supplierGroups}
          getDate={getDate}
          colSpan={report.isAllCompanies ? 8 : 7}
        />
      )}
    </div>
  );
}

/** Cards and an empty filtered report have no usable table headings. */
function ContainerReportFilterControls({
  report,
  cardLayout,
}: {
  report: ReturnType<typeof useContainerCostReportRows>;
  cardLayout: boolean;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <>
      {(cardLayout || report.noMatches) && report.total > 0 && (
        <ColumnFilterToolbar
          compact={false}
          testId="container-cost-report-filters"
          label={t("analytics.containerCostColumnFilters")}
        >
          {report.fields.map((field) => (
            <span key={field}>{report.renderFilter(field, cardLayout ? "mobile" : "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {report.active && (
        <FilteredNote
          shown={report.visible.length}
          total={report.total}
          clear={report.clear}
          testId="container-cost-report-filtered"
        />
      )}
    </>
  );
}
