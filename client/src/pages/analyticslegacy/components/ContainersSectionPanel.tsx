import { Card } from "@/components/ui/card";
import { Container as ContainerIcon } from "lucide-react";

import { FactoryAllContainersReport } from "./FactoryAllContainersReport";

import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { ContainerReportFilters } from "./ContainerReportFilters";
import { ContainerCostReport } from "./ContainerCostReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

export function ContainersSectionPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const {
    activeSection,
    appMode,
    containerData,
    containerPeriodFilter,
    formatAmount,
    loadingContainers,
    refetchContainers,
    reportAllCompanies,
    reportContainerStatus,
    reportSupplierKeys,
    selectedCompany,
    setContainerPeriodFilter,
    setReportAllCompanies,
    setReportContainerStatus,
    setReportSupplierKeys,
    userCompanies,
  } = analytics;
  return (
    <>
      {activeSection === "containers" && appMode === "factory" && <FactoryAllContainersReport />}

      {activeSection === "containers" && appMode !== "factory" && (
        <Card className="p-6">
          <ContainerReportHeading />

          <ContainerReportFilters
            containerPeriodFilter={containerPeriodFilter}
            setContainerPeriodFilter={setContainerPeriodFilter}
            containerData={containerData}
            reportSupplierKeys={reportSupplierKeys}
            setReportSupplierKeys={setReportSupplierKeys}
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
              supplierKeys={reportSupplierKeys}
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
            <ErrorState
              onAction={() => void refetchContainers()}
              actionLabel={t("analytics.tryAgain")}
              className="border-0"
            />
          )}
        </Card>
      )}
    </>
  );
}

function ContainerReportHeading() {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
          <ContainerIcon className="h-4 w-4" />
        </div>
        <h3 className="font-semibold text-base">{t("analytics.containerReportLabel")}</h3>
      </div>
    </div>
  );
}
