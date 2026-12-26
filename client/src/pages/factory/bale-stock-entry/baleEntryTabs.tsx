import type { Company } from "../../../contexts/useCompanySelectionState";
import { TabsContent } from "@/components/ui/tabs";
import StockEntryHistory from "../../stockentryhistory/StockEntryHistory";
import GroundScan from "./GroundScan";
import DailyScan from "./DailyScan";
import PressingMachineManagement from "./PressingMachineManagement";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function pressingTab(showPressingMachines: boolean, mountedTabs: Set<string>, activeTab: string) {
  return (
    showPressingMachines && (
      <TabsContent value="pressing-machines" className="mt-4 min-w-0">
        {mountedTabs.has("pressing-machines") && (
          <PressingMachineManagement active={activeTab === "pressing-machines"} />
        )}
      </TabsContent>
    )
  );
}

export function dailyScanTab(showDailyScan: boolean, mountedTabs: Set<string>) {
  return (
    showDailyScan && (
      <TabsContent value="daily-scan" className="mt-0 min-w-0 p-0">
        {mountedTabs.has("daily-scan") && <DailyScan />}
      </TabsContent>
    )
  );
}

export function groundScanTab(showGroundScan: boolean, mountedTabs: Set<string>) {
  return (
    showGroundScan && (
      <TabsContent value="ground-scan" className="mt-0 min-w-0 p-0">
        {mountedTabs.has("ground-scan") && <GroundScan />}
      </TabsContent>
    )
  );
}

export function historyTab(showHistory: boolean, mountedTabs: Set<string>) {
  return (
    showHistory && (
      <TabsContent value="history" className="mt-0 min-w-0 p-0">
        {mountedTabs.has("history") && <StockEntryHistory />}
      </TabsContent>
    )
  );
}

export function tabHeading(activeTab: string) {
  return activeTab === "pressing-machines"
    ? factoryProductionText("factory-production.scanAndRecordBale")
    : factoryProductionText("factory-production.scanAndRecordBale2");
}

export function isVisibleTab(
  activeTab: string,
  showEntry: boolean,
  showHistory: boolean,
  showGroundScan: boolean,
  showDailyScan: boolean
) {
  return (
    (activeTab === "entry" && showEntry) ||
    (activeTab === "history" && showHistory) ||
    (activeTab === "ground-scan" && showGroundScan) ||
    (activeTab === "daily-scan" && showDailyScan)
  );
}

export function fallbackTab(
  showGroundScan: boolean,
  showDailyScan: boolean,
  showPressingMachines: boolean,
  showProductionTargets: boolean
) {
  return showGroundScan
    ? "ground-scan"
    : showDailyScan
      ? "daily-scan"
      : showPressingMachines
        ? "pressing-machines"
        : showProductionTargets
          ? "production-targets"
          : "entry";
}

export function resolveScopedAccess(myAccess: FactoryMyAccess | undefined, selectedCompany: Company | null) {
  const scopedAccess =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true ? myAccess : undefined;
  const hiddenTabs = scopedAccess?.hiddenCostFields ?? [
    "hide_tab_stockentry_entry",
    "hide_tab_stockentry_history",
    "hide_tab_stockentry_ground_scan",
    "hide_tab_stockentry_daily_scan",
    "hide_tab_stockentry_pressing_machines",
    "hide_tab_stockentry_production_targets",
  ];
  return { scopedAccess, hiddenTabs };
}
