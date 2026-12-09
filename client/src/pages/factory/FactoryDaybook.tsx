import { DaybookLinkedVoucherPreview } from "@/pages/daybook/DaybookVoucherPreview";
/**
 * Factory Daybook page shell, on the shared Daybook frame (header, export menu,
 * tabs in `?tab=`, filter bar, results table and states).
 *
 * The page keeps its original route/import path and default export; everything
 * it used to hold inline lives under ./daybook — the controller hook (state,
 * queries, mutations, filters, exports), the filter bar, the condensed table
 * and the dialog stack. This file is only composition.
 */
import { useQuery } from "@tanstack/react-query";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { DaybookHeader, DaybookPage, DaybookTabs } from "@/components/daybook/DaybookFrame";
import { useDaybookTab, type DaybookTab } from "@/components/daybook/useDaybookTab";
import { useFactoryDaybookModel } from "./daybook/useFactoryDaybookModel";
import { FactoryDaybookFilters } from "./daybook/FactoryDaybookFilters";
import { FactoryDaybookTable } from "./daybook/FactoryDaybookTable";
import { FactoryDaybookDialogs } from "./daybook/FactoryDaybookDialogs";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "./FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";

const DAYBOOK_HEADING = {
  title: "Factory Daybook",
  subtitle: "All factory transactions in one view",
};

export default function FactoryDaybook() {
  const { selectedCompany } = useCompany();
  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });

  if (!isFactoryHubAccessReady(accessQuery, selectedCompany?.id)) {
    return (
      <DaybookPage className="pb-6">
        <DaybookHeader {...DAYBOOK_HEADING} />
        <FactoryHubAccessState
          query={accessQuery}
          companyId={selectedCompany?.id}
          className=""
          loadingTestId="factory-daybook-access-loading"
        />
      </DaybookPage>
    );
  }

  const { data: myAccess } = accessQuery;
  const hiddenTabs =
    myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_daybook_transactions", "hide_tab_daybook_activity"];
  const visibleTabs: DaybookTab[] = [
    ...(!hiddenTabs.includes("hide_tab_daybook_transactions") ? (["transactions"] as const) : []),
    ...(!hiddenTabs.includes("hide_tab_daybook_activity") ? (["activity"] as const) : []),
  ];

  return <FactoryDaybookTabs key={selectedCompany?.id} visibleTabs={visibleTabs} />;
}

function FactoryDaybookTabs({ visibleTabs }: { visibleTabs: readonly DaybookTab[] }) {
  const [activeTab, setActiveTab] = useDaybookTab(visibleTabs);
  const effectiveTab = visibleTabs.includes(activeTab) ? activeTab : visibleTabs[0];
  if (!visibleTabs.includes("transactions")) {
    return (
      <DaybookPage className="pb-6">
        <DaybookHeader {...DAYBOOK_HEADING} />
        {effectiveTab ? (
          <DaybookTabs
            value={effectiveTab}
            onValueChange={setActiveTab}
            tabs={visibleTabs}
            label="Factory daybook sections"
          >
            {null}
          </DaybookTabs>
        ) : (
          <RestrictedTabsState />
        )}
      </DaybookPage>
    );
  }
  return <AuthorizedDaybook activeTab={effectiveTab} setTab={setActiveTab} tabs={visibleTabs} />;
}

function AuthorizedDaybook({
  activeTab,
  setTab,
  tabs,
}: {
  activeTab: DaybookTab;
  setTab: (tab: DaybookTab) => void;
  tabs: readonly DaybookTab[];
}) {
  const transactionsActive = activeTab === "transactions";
  const model = useFactoryDaybookModel(transactionsActive);
  return (
    <DaybookPage className="pb-6">
      <DaybookHeader
        {...DAYBOOK_HEADING}
        exportBusy={model.isExportingDetailed}
        exportDisabled={transactionsActive && model.filteredEntries.length === 0}
        exportOptions={
          model.showAmounts
            ? [
                { id: "daybook-summary", label: "Summary", kind: "excel", onSelect: model.handleExportToExcel },
                { id: "daybook-detail", label: "Detailed", kind: "excel", onSelect: model.handleExportDetailedToExcel },
              ]
            : undefined
        }
      />
      <DaybookTabs value={activeTab} onValueChange={setTab} tabs={tabs} label="Factory daybook sections">
        <FactoryDaybookFilters model={model} />
        <FactoryDaybookTable model={model} />
        <FactoryDaybookDialogs model={model} />
      </DaybookTabs>
      {model.showAmounts && <DaybookLinkedVoucherPreview />}
      {model.AdminDialog}
    </DaybookPage>
  );
}
