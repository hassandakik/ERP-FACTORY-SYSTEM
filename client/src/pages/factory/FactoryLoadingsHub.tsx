import { useQuery } from "@tanstack/react-query";
import FactoryContainerLoadingScan from "./factorycontainerloadingscan/FactoryContainerLoadingScan";
import FactoryPendingLoadings from "./pendingloadings/FactoryPendingLoadings";
import FactoryPriorityScan from "./priority-scan/FactoryPriorityScan";
import { Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePriorityScanText } from "@/i18n/priorityScanTranslations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

type LoadingsTab = "loadings" | "pending" | "priority";
const ALL_LOADING_TABS: readonly LoadingsTab[] = ["loadings", "pending", "priority"];

export default function FactoryLoadingsHub() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { selectedCompany } = useCompany();
  const { language } = useApplicationLanguage();
  const priorityScanLabel = translatePriorityScanText("priorityScan", language);

  const { data: settings } = useQuery({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch(API.factory.settings.path);
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_invoicing_loadings_tab", "hide_tab_loadings_pending"];

  const showLoadings = !hiddenTabs.includes("hide_invoicing_loadings_tab");
  const showPending =
    settings?.loadingsTabPendingEnabled !== false && !hiddenTabs.includes("hide_tab_loadings_pending");
  const { allowedTabs, visibleTabs, showPriority } = resolveVisibleTabs(showLoadings, showPending);
  const accessReady = myAccess?.companyId === selectedCompany?.id;
  const [effectiveActiveTab, setActiveTab] = useHubQueryState<LoadingsTab>({
    key: "tab",
    // Until access loads, keep a deep-linked tab instead of stripping it.
    allowedValues: accessReady ? allowedTabs : ALL_LOADING_TABS,
    knownValues: ALL_LOADING_TABS,
    defaultValue: visibleTabs[0] ?? "loadings",
  });

  if (!accessReady) return <LoadingSkeleton variant="page" className="p-4" />;

  const loadingSelected = effectiveActiveTab === "loadings" || effectiveActiveTab === "pending";

  function handleTabChange(value: LoadingsTab) {
    setActiveTab(value);
  }

  const renderFactoryContainerLoadingScan = () => (
    <div className="flex-1 overflow-auto min-h-0">
      {visibleTabs.length === 0 && <RestrictedTabsState />}
      {loadingSelected && showPending && <FactoryPendingLoadings allowNewLoading={showLoadings} />}
      {effectiveActiveTab === "loadings" && showLoadings && !showPending && <FactoryContainerLoadingScan embedded />}
      {effectiveActiveTab === "priority" && showPriority && <FactoryPriorityScan />}
    </div>
  );
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="border-b bg-background shrink-0">
        {/* Header row */}
        <div className="px-4 pt-4 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-3">
          <LoadingsPageHeader language={language} />
        </div>
        {/* Tab row */}
        <TabsList className="px-4" aria-label={t("factory-setup.factorySections")}>
          {(showLoadings || showPending) && (
            <PillTabButton
              selected={loadingSelected}
              data-testid="tab-container-loadings"
              onClick={() => handleTabChange("loadings")}
            >
              {t("factory-setup.loading")}
            </PillTabButton>
          )}
          {showPriority && (
            <PillTabButton
              selected={effectiveActiveTab === "priority"}
              data-testid="tab-priority-scan"
              onClick={() => handleTabChange("priority")}
            >
              {priorityScanLabel}
            </PillTabButton>
          )}
        </TabsList>
      </div>
      {renderFactoryContainerLoadingScan()}
    </div>
  );
}

function LoadingsPageHeader({ language }: { language: ReturnType<typeof useApplicationLanguage>["language"] }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <PageHeader
      title={t("factory-setup.loadings")}
      subtitle={translatePriorityScanText("loadingsHubSubtitle", language)}
      icon={<Truck className="h-5 w-5" />}
      showBackButton={false}
    />
  );
}

function resolveVisibleTabs(showLoadings: boolean, showPending: boolean) {
  const showPriority = showLoadings && showPending;

  const visibleTabs: LoadingsTab[] = [
    ...(showLoadings || showPending ? (["loadings"] as const) : []),
    ...(showPriority ? (["priority"] as const) : []),
  ];
  // Keep bookmarked ?tab=pending links working without a separate tab.
  const allowedTabs: LoadingsTab[] = showPending ? [...visibleTabs, "pending"] : visibleTabs;
  return { allowedTabs, visibleTabs, showPriority };
}
