import { useQuery } from "@tanstack/react-query";
import { Users, Package, Boxes } from "lucide-react";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { PageHeader } from "@/components/PageHeader";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";

import type { ImportTab } from "./factoryimport/types";
import { SupplierImport } from "./factoryimport/components/SupplierImport";
import { RawStockImport } from "./factoryimport/components/RawStockImport";
import { BaleImport } from "./factoryimport/components/BaleImport";
import { OpeningStockImport } from "./factoryimport/components/OpeningStockImport";
import { SupplierObEdit } from "./factoryimport/components/SupplierObEdit";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "./FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";

const IMPORT_TABS: { key: ImportTab; label: string; icon: typeof Users; hiddenKey: string }[] = [
  { key: "suppliers", label: "Supplier Balances", icon: Users, hiddenKey: "hide_tab_import_suppliers" },
  { key: "raw-stock", label: "Raw Stock", icon: Package, hiddenKey: "hide_tab_import_raw_stock" },
  { key: "bales", label: "Bales Inventory", icon: Boxes, hiddenKey: "hide_tab_import_bales" },
  { key: "opening-stock", label: "Opening Raw Stock", icon: Package, hiddenKey: "hide_tab_import_opening_stock" },
  { key: "ob-edit", label: "Edit Opening Balance", icon: Users, hiddenKey: "hide_tab_import_ob_edit" },
];
const IMPORT_TAB_KEYS = IMPORT_TABS.map((tab) => tab.key);

export default function FactoryImport() {
  const { selectedCompany } = useCompany();
  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const { data: myAccess } = accessQuery;
  const accessReady = isFactoryHubAccessReady(accessQuery, selectedCompany?.id);
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : IMPORT_TABS.map((tab) => tab.hiddenKey);
  const tabs = accessReady ? IMPORT_TABS.filter((tab) => !hiddenTabs.includes(tab.hiddenKey)) : [];

  if (!accessReady) {
    return <FactoryHubAccessState query={accessQuery} companyId={selectedCompany?.id} />;
  }

  return <FactoryImportTabs tabs={tabs} />;
}

function FactoryImportTabs({ tabs }: { tabs: typeof IMPORT_TABS }) {
  const allowedTabs = tabs.map((tab) => tab.key);
  const [requestedTab, setActiveTab] = useHubQueryState({
    key: "tab",
    allowedValues: allowedTabs,
    knownValues: IMPORT_TAB_KEYS,
    defaultValue: "suppliers",
  });
  const activeTab = allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0];
  if (!activeTab) return <RestrictedTabsState />;

  return (
    <div className="min-w-0 space-y-4" data-testid="factory-import-page">
      {/* Page title: the navigation label of /factory/import. */}
      <PageHeader title="Import" />
      <div className="erp-mobile-scroll-tabs pb-1" data-testid="factory-import-tabs">
        <TabsList className="w-max min-w-full sm:min-w-0 sm:w-fit" aria-label="Factory import sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <PillTabButton
                key={tab.key}
                selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                data-testid={`tab-import-${tab.key}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {tab.label}
              </PillTabButton>
            );
          })}
        </TabsList>
      </div>

      <div className="min-w-0">
        {activeTab === "suppliers" && <SupplierImport />}
        {activeTab === "raw-stock" && <RawStockImport />}
        {activeTab === "bales" && <BaleImport />}
        {activeTab === "opening-stock" && <OpeningStockImport />}
        {activeTab === "ob-edit" && <SupplierObEdit />}
      </div>
    </div>
  );
}
