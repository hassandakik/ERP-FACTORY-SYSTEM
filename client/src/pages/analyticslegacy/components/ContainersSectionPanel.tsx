import { Card } from "@/components/ui/card";
import { Container as ContainerIcon } from "lucide-react";

import type { ReportContainer } from "../types";
import { FactoryAllContainersReport } from "./FactoryAllContainersReport";

import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { ContainersSectionPanelSection1 } from "./ContainersSectionPanelSection1";
import { ContainersSectionPanelSection2 } from "./ContainersSectionPanelSection2";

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

          <ContainersSectionPanelSection1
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
            (() => {
              const isAllCompanies = reportAllCompanies === "all";
              const dateCol = reportContainerStatus === "Offloaded" ? "Offload Date" : "Import Date";
              const getDate = (c: ReportContainer) =>
                reportContainerStatus === "Offloaded" ? c.offloadDate || "-" : c.importDate || "-";

              // Client-side supplier filter
              const visibleContainers =
                reportSupplierIds.length === 0
                  ? containerData.containers
                  : containerData.containers.filter((c) => reportSupplierIds.includes(c.supplierId));

              // Group by supplierId, sorted alphabetically; within each group sort by date DESC
              const supplierMap = new Map<
                number,
                {
                  supplierId: number;
                  supplierName: string;
                  containers: ReportContainer[];
                  grandTotal: number;
                  offloadingCharges: number;
                  totalContainerCost: number;
                }
              >();
              for (const c of visibleContainers) {
                if (!supplierMap.has(c.supplierId)) {
                  supplierMap.set(c.supplierId, {
                    supplierId: c.supplierId,
                    supplierName: c.supplierName,
                    containers: [],
                    grandTotal: 0,
                    offloadingCharges: 0,
                    totalContainerCost: 0,
                  });
                }
                const g = supplierMap.get(c.supplierId)!;
                g.containers.push(c);
                g.grandTotal += parseFloat(c.grandTotal || "0");
                g.offloadingCharges += parseFloat(c.offloadingCharges || "0");
                g.totalContainerCost += parseFloat(c.totalContainerCost || "0");
              }
              const supplierGroups = Array.from(supplierMap.values()).sort((a, b) =>
                a.supplierName.localeCompare(b.supplierName)
              );
              for (const g of supplierGroups) {
                g.containers.sort((a, b) => getDate(b).localeCompare(getDate(a)));
              }
              const visibleGrandTotal = visibleContainers.reduce((s, c) => s + parseFloat(c.grandTotal || "0"), 0);
              const visibleOffloadingCharges = visibleContainers.reduce(
                (s, c) => s + parseFloat(c.offloadingCharges || "0"),
                0
              );
              const visibleTotalCost = visibleContainers.reduce(
                (s, c) => s + parseFloat(c.totalContainerCost || "0"),
                0
              );
              const colSpan = isAllCompanies ? 8 : 7;

              return (
                <ContainersSectionPanelSection2
                  formatAmount={formatAmount}
                  visibleGrandTotal={visibleGrandTotal}
                  visibleOffloadingCharges={visibleOffloadingCharges}
                  visibleContainers={visibleContainers}
                  visibleTotalCost={visibleTotalCost}
                  isAllCompanies={isAllCompanies}
                  dateCol={dateCol}
                  supplierGroups={supplierGroups}
                  getDate={getDate}
                  colSpan={colSpan}
                />
              );
            })()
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
