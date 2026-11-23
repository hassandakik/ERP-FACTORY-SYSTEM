// Extracted from ./useFactoryWorkerDetailModelPart1.ts
import { FACTORY_WORKERS_HUB_TABS } from "@/factory/config/navigationPresentation";
import type { useFactoryWorkerDetailModelPart1Part1 } from "./useFactoryWorkerDetailModelPart1Part1";

export function useFactoryWorkerDetailModelPart1Part2({
  myAccess,
  selectedCompany,
  tabSettings,
}: Pick<ReturnType<typeof useFactoryWorkerDetailModelPart1Part1>, "myAccess" | "selectedCompany" | "tabSettings">) {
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
