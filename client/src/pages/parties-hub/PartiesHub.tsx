import { RestrictedPartyDirectory } from "./RestrictedPartyDirectory";
import { customHubTabAllowed } from "@shared/customRoutePages";
import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadingState } from "@/components/ui/page-state";
import { Truck, Users, Calculator } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { canAccessErpFeature, type ErpFeatureAccess } from "@/app/erpAccess";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { partiesHubTabImports } from "./partiesHubTabImports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog, partiesHubText } from "@/i18n/catalog/parties-hub";

const Suppliers = lazy(partiesHubTabImports.suppliers);
const Customers = lazy(partiesHubTabImports.customers);
const SupplierProfitCheck = lazy(partiesHubTabImports["profit-check"]);

const TABS = [
  {
    key: "suppliers",
    get label() {
      return partiesHubText("parties-hub.suppliers");
    },
    icon: Truck,
    featureKey: "suppliers" as const,
  },
  {
    key: "customers",
    get label() {
      return partiesHubText("parties-hub.customers");
    },
    icon: Users,
    featureKey: "customers" as const,
  },
  {
    key: "profit-check",
    get label() {
      return partiesHubText("parties-hub.profitCheck");
    },
    icon: Calculator,
    featureKey: "suppliers" as const,
  },
] as const;

const TAB_KEYS = TABS.map((tab) => tab.key);

export default function PartiesHub({ access }: { access?: ErpFeatureAccess }) {
  const { t: mt } = useModuleTranslation(partiesHubCatalog);
  const { selectedCompany } = useCompany();
  const visibleTabs = TABS.filter(
    (tab) =>
      canAccessErpFeature(access, tab.featureKey) &&
      customHubTabAllowed(access?.customRoutePaths, "/parties", tab.key) &&
      (tab.key !== "profit-check" ||
        (selectedCompany?.companyType !== "retail" && access?.financialFields === undefined))
  );
  const visibleKeys = visibleTabs.map((tab) => tab.key);

  const [activeTab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: visibleKeys,
    knownValues: TAB_KEYS,
    defaultValue: visibleKeys[0] ?? "suppliers",
  });

  if (visibleTabs.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <div className="flex min-w-0 flex-col h-full">
      <div className={cn("px-3 pt-3 sm:px-4", QUIET_HEADER_CLASS)}>
        <PageHeader
          title={mt("parties-hub.parties")}
          subtitle={mt("parties-hub.suppliersAndCustomers")}
          showBackButton={false}
        />
      </div>
      <Tabs
        value={activeTab}
        onValueChange={(value) => setTab(value as (typeof TAB_KEYS)[number])}
        className="flex min-w-0 flex-col h-full"
      >
        <div className="px-3 sm:px-4">
          <TabsList aria-label={mt("parties-hub.partiesSections")}>
            {visibleTabs.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {visibleTabs.map((t) => (
          <TabsContent key={t.key} value={t.key} className="flex-1 min-w-0 overflow-auto m-0 p-0">
            <Suspense fallback={<LoadingState className="m-4" />}>
              <PartyTabContent tab={t.key} access={access} companyId={selectedCompany?.id} />
            </Suspense>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function PartyTabContent({
  tab,
  access,
  companyId,
}: {
  tab: (typeof TAB_KEYS)[number];
  access?: ErpFeatureAccess;
  companyId?: number;
}) {
  if (tab === "profit-check") return <SupplierProfitCheck embedded />;
  const field = tab === "suppliers" ? "fld_supplier_balance" : "fld_customer_balance";
  if (access?.financialFields && !access.financialFields.includes(field))
    return <RestrictedPartyDirectory kind={tab} companyId={companyId} />;
  return tab === "suppliers" ? <Suppliers embedded /> : <Customers embedded />;
}
