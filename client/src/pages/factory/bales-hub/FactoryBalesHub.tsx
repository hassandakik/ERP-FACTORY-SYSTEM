import { useQuery } from "@tanstack/react-query";
import { Boxes, Package, ScanBarcode, Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FactoryArabicTranslationActions } from "@/components/FactoryArabicTranslationActions";
import BalesHistory from "../baleshistory/BalesHistory";
import BarcodeLookup from "../../barcodelookup/BarcodeLookup";
import BaleProducts from "../../bale-products-bilingual/BaleProductsBilingual";
import CustomerLoading from "./CustomerLoading";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useFactoryNavigationAccess } from "@/hooks/useFactoryNavigationAccess";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "../FactoryHubAccessState";
import "./balesExplorerModern.css";
import "./balesExplorerTableAndToolbar.css";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type BalesTab = "history" | "barcode" | "products" | "customer-loading";

const ALL_BALES_TABS: readonly BalesTab[] = ["history", "barcode", "products", "customer-loading"];

export default function FactoryBalesHub() {
  const { selectedCompany } = useCompany();
  const navigationAccess = useFactoryNavigationAccess();
  const { data: settings } = useQuery({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch(API.factory.settings.path);
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
  });

  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const { data: myAccess } = accessQuery;
  const hasFactoryAccess = myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true;

  if (
    !selectedCompany ||
    !isFactoryHubAccessReady(accessQuery, selectedCompany.id) ||
    (hasFactoryAccess && !navigationAccess.ready)
  ) {
    return <FactoryHubAccessState query={accessQuery} companyId={selectedCompany?.id} />;
  }

  const hiddenTabs = hasFactoryAccess
    ? myAccess.hiddenCostFields
    : [
        "hide_tab_bales_history",
        "hide_tab_bales_barcode",
        "hide_tab_bales_products",
        "hide_tab_bales_customer_loading",
      ];

  const visibleTabs: BalesTab[] = [
    !hiddenTabs.includes("hide_tab_bales_history") ? "history" : null,
    settings?.balesTabBarcodeEnabled !== false && !hiddenTabs.includes("hide_tab_bales_barcode") ? "barcode" : null,
    !hiddenTabs.includes("hide_tab_bales_products") ? "products" : null,
    !hiddenTabs.includes("hide_tab_bales_customer_loading") ? "customer-loading" : null,
  ].filter((tab): tab is BalesTab => tab !== null);

  return <FactoryBalesTabs visibleTabs={visibleTabs} />;
}

function FactoryBalesTabs({ visibleTabs }: { visibleTabs: readonly BalesTab[] }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [activeTab, setActiveTab] = useHubQueryState<BalesTab>({
    key: "tab",
    allowedValues: visibleTabs,
    knownValues: ALL_BALES_TABS,
    defaultValue: visibleTabs[0] ?? "history",
  });

  if (visibleTabs.length === 0) {
    return <RestrictedTabsState />;
  }

  const show = (tab: BalesTab) => visibleTabs.includes(tab);

  return (
    <div className="bales-explorer-page flex h-full min-w-0 flex-col">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as BalesTab)}
        className="flex h-full min-w-0 flex-col"
      >
        {/* Shared page-header grammar (accent bar, icon, subtitle) like the other hubs and the ERP pages. */}
        <div className="bales-explorer-hero shrink-0 px-4 pt-4 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-2">
          <Bales2PageHeader />
        </div>
        <div className="bales-explorer-nav flex min-w-0 shrink-0 items-center gap-2 px-4 pb-3">
          <TabsList className="min-w-0 flex-1" aria-label={t("factory-stock.baleExplorerSections")}>
            {show("history") && (
              <TabsTrigger value="history" data-testid="tab-bales-history">
                <Package className="h-4 w-4" aria-hidden="true" />
                {t("factory-stock.bales2")}
              </TabsTrigger>
            )}
            {show("barcode") && (
              <TabsTrigger value="barcode" data-testid="tab-barcode-lookup">
                <ScanBarcode className="h-4 w-4" aria-hidden="true" />
                {t("factory-stock.barcodeLookup")}
              </TabsTrigger>
            )}
            {show("products") && (
              <TabsTrigger value="products" data-testid="tab-bale-products">
                <Boxes className="h-4 w-4" aria-hidden="true" />
                {t("factory-stock.baleProducts")}
              </TabsTrigger>
            )}
            {show("customer-loading") && (
              <TabsTrigger value="customer-loading" data-testid="tab-customer-loading">
                <Truck className="h-4 w-4" aria-hidden="true" />
                {t("factory-stock.customerLoading")}
              </TabsTrigger>
            )}
          </TabsList>
          {activeTab === "products" && <FactoryArabicTranslationActions className="pb-1" />}
        </div>

        {show("history") && (
          <TabsContent value="history" className="bales-explorer-body mt-0 flex-1 overflow-auto">
            <div className="p-3 sm:p-4">
              <BalesHistory embedded />
            </div>
          </TabsContent>
        )}
        {show("barcode") && (
          <TabsContent value="barcode" className="mt-0 flex-1 overflow-auto">
            <BarcodeLookup embedded />
          </TabsContent>
        )}
        {show("products") && (
          <TabsContent value="products" className="mt-0 flex-1 overflow-auto">
            <BaleProducts embedded />
          </TabsContent>
        )}
        {show("customer-loading") && (
          <TabsContent value="customer-loading" className="mt-0 flex-1 overflow-auto">
            <CustomerLoading />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function Bales2PageHeader() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <PageHeader
      title={t("factory-stock.bales2")}
      subtitle={t("factory-stock.baleHistoryBarcodeLookup")}
      icon={<Package className="h-5 w-5" />}
      showBackButton={false}
    />
  );
}
