import { customHubTabAllowed } from "@shared/customRoutePages";
import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { Package, Search, Ship, Truck, type LucideIcon } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { stockHubTabImports } from "@/pages/stock-hub/stockHubTabImports";
// Load only the selected Stock tab. These screens have sizable independent
// import, Excel, container and inventory dependencies; downloading all four
// before the first tab renders delays Properties and ERP navigation.
const StockItems = lazy(stockHubTabImports.items);
const StockQuery = lazy(stockHubTabImports.query);
const OffloadItemSearch = lazy(stockHubTabImports.offload);
const StockOTW = lazy(stockHubTabImports.otw);
import { canAccessErpFeature, type ErpFeatureAccess } from "@/app/erpAccess";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockHubCatalog, stockHubText } from "@/i18n/catalog/stock-hub";

const TABS = [
  {
    value: "items",
    get label() {
      return stockHubText("stock-hub.stockItems");
    },
    icon: Package,
    featureKey: "stock_items" as const,
  },
  {
    value: "query",
    get label() {
      return stockHubText("stock-hub.stockQuery");
    },
    icon: Search,
    featureKey: "stock_query" as const,
  },
  {
    value: "offload",
    get label() {
      return stockHubText("stock-hub.offloadSearch");
    },
    icon: Truck,
    featureKey: "stock_items" as const,
  },
  {
    value: "otw",
    get label() {
      return stockHubText("stock-hub.onTheWay");
    },
    icon: Ship,
    featureKey: "stock_otw" as const,
  },
] as const;

const TAB_VALUES = TABS.map((tab) => tab.value);

export default function StockHub({ access }: { access?: ErpFeatureAccess }) {
  const { t } = useModuleTranslation(stockHubCatalog);
  const visibleTabs = TABS.filter((tab) => stockTabAllowed(access, tab));
  const visibleValues = visibleTabs.map((tab) => tab.value);

  const [activeTab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: visibleValues,
    knownValues: TAB_VALUES,
    defaultValue: visibleValues[0] ?? "items",
  });

  if (visibleTabs.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setTab(value as (typeof TAB_VALUES)[number])}
      className="stock-hub-shell min-w-0"
    >
      <StockSectionTabs tabs={visibleTabs} />
      <TabsContent value="items" className="m-0">
        <Suspense
          fallback={
            <div role="status" className="p-6 text-sm text-muted-foreground">
              {t("stock-hub.loadingStockItems")}
            </div>
          }
        >
          {visibleValues.includes("items") && <StockItems />}
        </Suspense>
      </TabsContent>
      <TabsContent value="query" className="m-0">
        <Suspense
          fallback={
            <div role="status" className="p-6 text-sm text-muted-foreground">
              {t("stock-hub.loadingStockQuery")}
            </div>
          }
        >
          {visibleValues.includes("query") && <StockQuery directoryOnly={access?.strictDataReads === true} />}
        </Suspense>
      </TabsContent>
      <TabsContent value="offload" className="m-0">
        <Suspense
          fallback={
            <div role="status" className="p-6 text-sm text-muted-foreground">
              {t("stock-hub.loadingOffloadSearch")}
            </div>
          }
        >
          {visibleValues.includes("offload") && <OffloadItemSearch />}
        </Suspense>
      </TabsContent>
      <TabsContent value="otw" className="m-0">
        <Suspense
          fallback={
            <div role="status" className="p-6 text-sm text-muted-foreground">
              {t("stock-hub.loadingOnTheWay")}
            </div>
          }
        >
          {visibleValues.includes("otw") && <StockOTW />}
        </Suspense>
      </TabsContent>
    </Tabs>
  );
}

function stockTabAllowed(access: ErpFeatureAccess | undefined, tab: (typeof TABS)[number]) {
  return (
    canAccessErpFeature(access, tab.featureKey) && customHubTabAllowed(access?.customRoutePaths, "/stock", tab.value)
  );
}

function StockSectionTabs({ tabs }: { tabs: { value: string; label: string; icon: LucideIcon }[] }) {
  const { t } = useModuleTranslation(stockHubCatalog);
  return (
    <TabsList className="mb-5" aria-label={t("stock-hub.stockSections")}>
      {tabs.map(({ value, label, icon: Icon }) => (
        <TabsTrigger key={value} value={value} data-testid={`tab-stock-${value}`}>
          <Icon className="h-4 w-4 shrink-0" />
          {label}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
