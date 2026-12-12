import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { FactoryWorkerSettings } from "./useFactoryWorkersModel";
import type { Company } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";

function visibleWorkerPages(
  myAccess: FactoryMyAccess | undefined,
  settings: FactoryWorkerSettings | undefined,
  accessReady: boolean
) {
  const hiddenTabs =
    accessReady && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_workers_list", "hide_tab_workers_categories"];
  const showWorkersList = !hiddenTabs.includes("hide_tab_workers_list");

  const showCategories =
    settings?.workersTabCategoriesEnabled !== false && !hiddenTabs.includes("hide_tab_workers_categories");
  return { showWorkersList, showCategories };
}

export function useWorkerRosterMode(selectedCompany: Company | null) {
  const { data: settings } = useQuery<FactoryWorkerSettings>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 60000,
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const accessReady = selectedCompany != null && myAccess?.companyId === selectedCompany.id;
  const { showWorkersList, showCategories } = visibleWorkerPages(myAccess, settings, accessReady);
  const modes = [...(showWorkersList ? (["list"] as const) : []), ...(showCategories ? (["categories"] as const) : [])];
  const [mode, setMode] = useHubQueryState<"list" | "categories">({
    key: "mode",
    allowedValues: modes,
    knownValues: ["list", "categories"],
    defaultValue: showWorkersList ? "list" : "categories",
    omitDefault: true,
    enabled: accessReady,
  });
  const rosterVisible = !!selectedCompany && showWorkersList && mode === "list";
  const categoriesVisible = !!selectedCompany && showCategories && mode === "categories";
  return { mode, setMode, showWorkersList, showCategories, rosterVisible, categoriesVisible };
}
