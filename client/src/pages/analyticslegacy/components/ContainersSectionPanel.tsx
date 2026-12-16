import { Card } from "@/components/ui/card";
import { Container as ContainerIcon } from "lucide-react";

import { FactoryAllContainersReport } from "./FactoryAllContainersReport";

import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { ContainerReportFilters } from "./ContainerReportFilters";
import { ContainerCostReport } from "./ContainerCostReport";

export function ContainersSectionPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const {
    activeSection,
    appMode,
    containerData,
    containerPeriodFilter,
    formatAmount,
    loadingContainers,
    reportAllCompanies,
    reportContainerStatus,
    reportSupplierIds,
    selectedCompany,
    setContainerPeriodFilter,
    setReportAllCompanies,
    setReportContainerStatus,
    setReportSupplierIds,
    userCompanies,
  } = analytics;
  return (
    <>
      {activeSection === "containers" && appMode === "factory" && <FactoryAllContainersReport />}

      {activeSection === "containers" && appMode !== "factory" && (
        <Card className="p-6">
          <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                <ContainerIcon className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-base">Container Report</h3>
            </div>
          </div>

          <ContainerReportFilters
            containerPeriodFilter={containerPeriodFilter}
            setContainerPeriodFilter={setContainerPeriodFilter}
            containerData={containerData}
            reportSupplierIds={reportSupplierIds}
            setReportSupplierIds={setReportSupplierIds}
            reportContainerStatus={reportContainerStatus}
            setReportContainerStatus={setReportContainerStatus}
            reportAllCompanies={reportAllCompanies}
            setReportAllCompanies={setReportAllCompanies}
            userCompanies={userCompanies}
          />

          {loadingContainers ? (
            <LoadingState className="border-0" />
          ) : containerData ? (
            <ContainerCostReport
              containers={containerData.containers}
              supplierIds={reportSupplierIds}
              status={reportContainerStatus}
              allCompanies={reportAllCompanies}
              scope={JSON.stringify([
                selectedCompany?.id ?? null,
                containerPeriodFilter.fromDate ?? null,
                containerPeriodFilter.toDate ?? null,
                reportContainerStatus,
                reportAllCompanies,
              ])}
              formatAmount={formatAmount}
            />
          ) : (
            <EmptyState
              icon={ContainerIcon}
              title="No data yet"
              description="Adjust the filters above to load the report"
              className="border-0"
            />
          )}
        </Card>
      )}
    </>
  );
}
