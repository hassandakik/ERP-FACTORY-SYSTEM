// Extracted from ./useFactoryWorkerDetailState.ts
import { FACTORY_WORKERS_HUB_TABS } from "@/pages/factory/config/navigationPresentation";
import type { useFactoryWorkerDetailContext } from "./useFactoryWorkerDetailContext";

export function useFactoryWorkerDetailTabVisibility({
  myAccess,
  selectedCompany,
  tabSettings,
}: Pick<ReturnType<typeof useFactoryWorkerDetailContext>, "myAccess" | "selectedCompany" | "tabSettings">) {
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : [
          "hide_tab_workerdetail_profile",
          "hide_tab_workerdetail_statement",
          "hide_tab_workerdetail_advances",
          "hide_tab_workerdetail_bales",
          "hide_tab_workerdetail_documents",
          FACTORY_WORKERS_HUB_TABS.attendance,
        ];
  const showProfile = !hiddenTabs.includes("hide_tab_workerdetail_profile");

  const showStatement =
    tabSettings?.workerDetailTabStatementEnabled !== false && !hiddenTabs.includes("hide_tab_workerdetail_statement");
  const showAdvances =
    tabSettings?.workerDetailTabAdvancesEnabled !== false && !hiddenTabs.includes("hide_tab_workerdetail_advances");
  const showBales =
    tabSettings?.workerDetailTabBalesEnabled !== false && !hiddenTabs.includes("hide_tab_workerdetail_bales");
  return { hiddenTabs, showProfile, showStatement, showAdvances, showBales };
}
