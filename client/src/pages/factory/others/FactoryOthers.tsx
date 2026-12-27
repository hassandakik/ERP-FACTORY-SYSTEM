import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getSupplierReturnsCopy } from "@/i18n/supplierReturnsTranslations";
import { getFinalizedSaleReturnCopy } from "@/i18n/factoryFinalizedSaleReturnTranslations";
import { BarChart3, GitCompareArrows, PackageMinus, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useFactoryNavigationAccess } from "@/hooks/useFactoryNavigationAccess";
import ProductionComparison from "../productioncomparison/ProductionComparison";
import ProductComparisonCharts from "../productcomparison/ProductComparisonCharts";
import FactorySupplierReturns from "../supplier-returns/FactorySupplierReturns";
import FactoryFinalizedSaleReturns from "./FactoryFinalizedSaleReturns";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

type OthersTab = "comparison" | "product-comparison" | "supplier-returns" | "sale-returns";
const ALL_TABS: readonly OthersTab[] = ["comparison", "product-comparison", "supplier-returns", "sale-returns"];

export default function FactoryOthers() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { ready, access, isPrivileged } = useFactoryNavigationAccess();
  const { language } = useApplicationLanguage();
  const copy = getSupplierReturnsCopy(language);
  const returnCopy = getFinalizedSaleReturnCopy(language);
  const { data: user } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const mayReturnToSupplier = hasRolePermission(user?.role, "system.admin");
  const hidden = isPrivileged ? [] : (access?.hiddenCostFields ?? []);
  const visibleTabs = ALL_TABS.filter((tab) =>
    tab === "supplier-returns" || tab === "sale-returns"
      ? mayReturnToSupplier
      : !hidden.includes(tab === "comparison" ? "hide_tab_overview_comparison" : "hide_tab_overview_product_comparison")
  );
  const [activeTab, setActiveTab] = useHubQueryState<OthersTab>({
    key: "tab",
    allowedValues: ready ? visibleTabs : ALL_TABS,
    knownValues: ALL_TABS,
    defaultValue: visibleTabs[0] ?? "comparison",
  });

  if (!ready) return <LoadingSkeleton variant="page" className="p-4" />;
  if (visibleTabs.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b px-4 pt-4 pb-3">
        <PageHeader title={t("factory-setup.others")} subtitle={copy.hubSubtitle} />
      </div>
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as OthersTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList className="mx-4 mt-3 shrink-0" aria-label={t("factory-setup.otherFactoryReports")}>
          {visibleTabs.includes("comparison") && (
            <TabsTrigger value="comparison" data-testid="tab-others-comparison">
              <GitCompareArrows className="me-1.5 h-4 w-4" /> {t("factory-setup.comparison")}
            </TabsTrigger>
          )}
          {visibleTabs.includes("product-comparison") && (
            <TabsTrigger value="product-comparison" data-testid="tab-others-product-comparison">
              <BarChart3 className="me-1.5 h-4 w-4" /> {t("factory-setup.productComparison")}
            </TabsTrigger>
          )}
          {mayReturnToSupplier && (
            <TabsTrigger value="supplier-returns" data-testid="tab-others-supplier-returns">
              <PackageMinus className="me-1.5 h-4 w-4" /> {copy.tab}
            </TabsTrigger>
          )}
          {mayReturnToSupplier && (
            <TabsTrigger value="sale-returns" data-testid="tab-others-sale-returns">
              <RotateCcw className="me-1.5 h-4 w-4" /> {returnCopy.tabLabel}
            </TabsTrigger>
          )}
        </TabsList>
        {visibleTabs.includes("comparison") && (
          <TabsContent value="comparison" className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden">
            <ProductionComparison embedded />
          </TabsContent>
        )}
        {visibleTabs.includes("product-comparison") && <TabsContentSection />}
        {mayReturnToSupplier && (
          <TabsContent
            value="supplier-returns"
            className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden"
          >
            <FactorySupplierReturns embedded />
          </TabsContent>
        )}
        {mayReturnToSupplier && (
          <TabsContent value="sale-returns" className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden">
            <FactoryFinalizedSaleReturns />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function TabsContentSection() {
  return (
    <TabsContent value="product-comparison" className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden">
      <ProductComparisonCharts />
    </TabsContent>
  );
}
