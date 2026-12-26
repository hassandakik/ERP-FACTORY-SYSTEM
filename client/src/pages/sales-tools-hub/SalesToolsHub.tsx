import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { Book, ArrowLeftRight, Tag, Replace } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { LoadingState } from "@/components/ui/page-state";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { AuthMe } from "@shared/apiTypes";
import { canAccessErpFeature, type ErpFeatureAccess } from "@/app/erpAccess";
import { API } from "@/lib/api/endpoints";
import { salesToolsHubTabImports } from "./salesToolsHubTabImports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesToolsHubCatalog, salesToolsHubText } from "@/i18n/catalog/sales-tools-hub";

const POSDaybook = lazy(salesToolsHubTabImports.daybook);
const StockTransfers = lazy(salesToolsHubTabImports.transfers);
const POSPriceList = lazy(salesToolsHubTabImports.pricelist);
const POSItemReplacement = lazy(salesToolsHubTabImports.replacement);

// These arrays are module-level constants so their references are stable across
// renders — safe to pass as allowedValues to useHubQueryState without memoising.
const POS_TABS = [
  {
    key: "daybook",
    get label() {
      return salesToolsHubText("sales-tools-hub.posDaybook");
    },
    icon: Book,
  },
  {
    key: "transfers",
    get label() {
      return salesToolsHubText("sales-tools-hub.stockTransfers");
    },
    icon: ArrowLeftRight,
  },
] as const;

const ERP_TABS = [
  {
    key: "transfers",
    get label() {
      return salesToolsHubText("sales-tools-hub.stockTransfers");
    },
    icon: ArrowLeftRight,
  },
  {
    key: "pricelist",
    get label() {
      return salesToolsHubText("sales-tools-hub.priceList");
    },
    icon: Tag,
  },
  {
    key: "replacement",
    get label() {
      return salesToolsHubText("sales-tools-hub.itemReplacement");
    },
    icon: Replace,
  },
] as const;

const POS_TAB_KEYS: readonly ("daybook" | "transfers")[] = POS_TABS.map((t) => t.key);
const ERP_TAB_KEYS: readonly ("transfers" | "pricelist" | "replacement")[] = ERP_TABS.map((t) => t.key);

export default function SalesToolsHub({ access }: { access?: ErpFeatureAccess }) {
  const { t: mt } = useModuleTranslation(salesToolsHubCatalog);
  const { data: user } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const { selectedCompany } = useCompany();

  const isPOS = (user?.currentRole ?? user?.role) === "POS";
  const tabs = isPOS
    ? POS_TABS.filter((tab) => tab.key !== "daybook" || canAccessErpFeature(access, "pos_daybook"))
    : ERP_TABS.filter(
        (tab) =>
          tab.key !== "replacement" || (canAccessErpFeature(access, "pos") && selectedCompany?.companyType !== "retail")
      );
  const knownTabKeys = isPOS ? POS_TAB_KEYS : ERP_TAB_KEYS;
  const tabKeys = tabs.map((tab) => tab.key);
  const defaultTab = tabKeys[0] ?? "transfers";

  const [activeTab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: tabKeys,
    knownValues: knownTabKeys,
    defaultValue: defaultTab,
  });

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setTab(value as "daybook" | "transfers" | "pricelist" | "replacement")}
      className="flex min-w-0 flex-col h-full"
    >
      <div className="border-b bg-background px-3 sm:px-4 py-2.5 shrink-0">
        <TabsList aria-label={mt("sales-tools-hub.salesTools")}>
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key} data-testid={`tab-${t.key}`}>
              <t.icon className="h-4 w-4 shrink-0" />
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <div className="flex-1 min-w-0 overflow-auto">
        <Suspense fallback={<LoadingState className="m-4" />}>
          <TabsContent value="daybook" className="m-0">
            <POSDaybook />
          </TabsContent>
          <TabsContent value="transfers" className="m-0">
            <StockTransfers hideVoucherNotes />
          </TabsContent>
          <TabsContent value="pricelist" className="m-0">
            <POSPriceList />
          </TabsContent>
          {tabs.some((tab) => tab.key === "replacement") && (
            <TabsContent value="replacement" className="m-0">
              <POSItemReplacement />
            </TabsContent>
          )}
        </Suspense>
      </div>
    </Tabs>
  );
}
