import { customHubTabAllowed } from "@shared/customRoutePages";
import { MapPin, Ship, Package, ArrowUpRight } from "lucide-react";
import { Link } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import LocationInventory from "@/pages/LocationInventory";
import StockOTW from "@/pages/stockotw/StockOTW";
import Containers from "@/pages/containers-page/ContainersPage";
import { canAccessErpFeature, type ErpFeatureAccess } from "@/app/erpAccess";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";

const TABS = [
  {
    value: "by-location",
    get label() {
      return locationInventoryText("location-inventory.byLocation");
    },
    icon: MapPin,
    featureKey: "location_inventory" as const,
  },
  {
    value: "on-the-way",
    get label() {
      return locationInventoryText("location-inventory.onTheWay");
    },
    icon: Ship,
    featureKey: "stock_otw" as const,
  },
  {
    value: "containers",
    get label() {
      return locationInventoryText("location-inventory.containers");
    },
    icon: Package,
    featureKey: "containers" as const,
  },
] as const;

const TAB_VALUES = TABS.map((tab) => tab.value);

export default function InventoryHub({ access }: { access?: ErpFeatureAccess }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { selectedCompany } = useCompany();
  const visibleTabs = TABS.filter(
    (tab) =>
      canAccessErpFeature(access, tab.featureKey) &&
      customHubTabAllowed(access?.customRoutePaths, "/inventory", tab.value)
  );
  const showStockShortcut =
    selectedCompany?.companyType !== "retail" &&
    (canAccessErpFeature(access, "stock_items") ||
      canAccessErpFeature(access, "stock_query") ||
      canAccessErpFeature(access, "stock_otw"));
  const stockHref = canAccessErpFeature(access, "stock_items")
    ? "/stock?tab=items"
    : canAccessErpFeature(access, "stock_query")
      ? "/stock?tab=query"
      : "/stock?tab=otw";
  const visibleValues = visibleTabs.map((tab) => tab.value);

  const [activeTab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: visibleValues,
    knownValues: TAB_VALUES,
    defaultValue: visibleValues[0] ?? "by-location",
  });

  if (visibleTabs.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <Tabs value={activeTab} onValueChange={(value) => setTab(value as (typeof TAB_VALUES)[number])} className="min-w-0">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TabsList aria-label={t("location-inventory.inventorySections")}>
          {visibleTabs.map(({ value, label, icon: Icon }) => (
            <TabsTrigger key={value} value={value} data-testid={`tab-${value}`}>
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {showStockShortcut && (
          <nav aria-label={t("location-inventory.relatedInventoryTools")} className="flex shrink-0">
            <Link
              href={stockHref}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
              data-testid="link-inventory-stock-hub"
            >
              {t("location-inventory.openStockWorkspace")} <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </nav>
        )}
      </div>
      <TabsContent value="by-location" className="m-0">
        {visibleValues.includes("by-location") && (
          <LocationInventory stockQueryEnabled={canAccessErpFeature(access, "stock_query")} />
        )}
      </TabsContent>
      <TabsContent value="on-the-way" className="m-0">
        {visibleValues.includes("on-the-way") && <StockOTW />}
      </TabsContent>
      <TabsContent value="containers" className="m-0">
        {visibleValues.includes("containers") && <Containers />}
      </TabsContent>
    </Tabs>
  );
}
