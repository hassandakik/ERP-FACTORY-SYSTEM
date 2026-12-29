import { PLAIN_HEADER_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { monthlyProductionMatrixQueryKey } from "../monthly-production-matrix/monthlyProductionMatrixQueryKey";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import FactoryShippingContainers from "@/pages/factory/dailyproductionreport/FactoryShippingContainers";
import FactoryStatusBuilder from "@/pages/factory/dailyproductionreport/FactoryStatusBuilder";
import FactoryOtwTrackingTab from "@/pages/factory/dailyproductionreport/FactoryOtwTrackingTab";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3, FlaskConical, Layers, Ship, TableProperties, Truck } from "lucide-react";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useFactoryNavigationAccess } from "@/hooks/useFactoryNavigationAccess";
import { useDailyProductionReport } from "./useDailyProductionReport";
import { ProductionTabPanel } from "./components/ProductionTabPanel";
import "../factoryshippingcontainers/shipping-redesign.css";
import "../factoryshippingcontainers/shipping-workspace-grid.css";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "../FactoryHubAccessState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

const loadMonthlyProduction = () => import("../monthly-production-matrix/FactoryMonthlyProductionMatrix");
const loadSheetsAndSacks = () => import("../factorysheetsandsacks/FactorySheetsAndSacks");
const FactoryMonthlyProductionMatrix = lazy(loadMonthlyProduction);
const FactorySheetsAndSacks = lazy(loadSheetsAndSacks);

type OverviewTab = "otw-tracking" | "production" | "monthly-production" | "shipping" | "sheets-sacks" | "sheets";
const OVERVIEW_TABS: readonly OverviewTab[] = [
  "otw-tracking",
  "production",
  "monthly-production",
  "shipping",
  "sheets-sacks",
  "sheets",
];
const HIDDEN_KEYS: Record<OverviewTab, string> = {
  "otw-tracking": "hide_tab_overview_otw_tracking",
  production: "hide_tab_overview_production",
  "monthly-production": "hide_tab_overview_monthly_production",
  shipping: "hide_tab_overview_shipping",
  "sheets-sacks": "hide_tab_overview_sheets_sacks",
  sheets: "hide_tab_overview_sheets",
};

// Keep page permissions for Monthly Production and Sheets & Sacks when embedding
// them in Overview. Moving navigation must not grant access to either workflow.
export default function DailyProductionReport() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const navigationAccess = useFactoryNavigationAccess();
  const { ready, accessQuery, authQuery } = navigationAccess;
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;

  if (authQuery.isError) {
    return (
      <ErrorState
        className="m-4"
        title={t("factory-production.factoryAccessCouldNot")}
        actionLabel={t("factory-production.tryAgain")}
        actionPending={authQuery.isFetching}
        onAction={() => void authQuery.refetch()}
      />
    );
  }
  if (!ready || !isFactoryHubAccessReady(accessQuery, companyId)) {
    return <FactoryHubAccessState query={accessQuery} companyId={companyId} />;
  }

  return <DailyProductionOverview companyId={companyId} navigationAccess={navigationAccess} />;
}

function DailyProductionOverview({
  companyId,
  navigationAccess: { canOpen, access, isPrivileged },
}: {
  companyId: number | undefined;
  navigationAccess: ReturnType<typeof useFactoryNavigationAccess>;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();

  // Preload the tab's component and data; React Query dedupes the fetch with the page mount.
  const warmMonthlyProduction = () => {
    void loadMonthlyProduction().catch(() => undefined);
    if (!companyId || !canOpen("/factory/monthly-production-matrix")) return;
    void queryClient
      .prefetchQuery({
        queryKey: monthlyProductionMatrixQueryKey(selectedCompany),
        staleTime: 60_000,
        queryFn: async () => {
          const res = await fetch("/api/factory/monthly-production-matrix", { credentials: "include" });
          if (!res.ok) throw new Error(t("factory-production.unableToPreloadMonthly"));
          return res.json();
        },
      })
      .catch(() => undefined);
  };
  const warmSheetsAndSacks = () => {
    void loadSheetsAndSacks().catch(() => undefined);
    if (!companyId || !canOpen("/factory/sheets-sacks")) return;
    void queryClient
      .prefetchQuery({
        queryKey: companyQueryKey("/api/factory/sheets-sacks", companyId),
        staleTime: 5 * 60_000,
        queryFn: async () => {
          const res = await fetch("/api/factory/sheets-sacks", { credentials: "include" });
          if (!res.ok) throw new Error(t("factory-production.unableToPreloadSheets"));
          return res.json();
        },
      })
      .catch(() => undefined);
  };
  const hidden = isPrivileged ? [] : (access?.hiddenCostFields ?? []);
  const visibleTabs = OVERVIEW_TABS.filter((tab) => {
    if (hidden.includes(HIDDEN_KEYS[tab])) return false;
    if (tab === "monthly-production") return canOpen("/factory/monthly-production-matrix");
    if (tab === "sheets-sacks") return canOpen("/factory/sheets-sacks");
    return true;
  });
  const [requestedTab, setActiveTab] = useHubQueryState<OverviewTab>({
    key: "section",
    legacyQueryKey: "tab",
    allowedValues: visibleTabs,
    knownValues: OVERVIEW_TABS,
    defaultValue: "production",
    clearKeys: ["tab"],
  });
  const show = (tab: OverviewTab) => visibleTabs.includes(tab);
  const activeTab = getActiveTab(show, requestedTab, visibleTabs);
  const report = useDailyProductionReport(activeTab === "production");

  const renderTableProperties = () => (
    <TabsList
      className={`mx-4 mt-3 w-auto shrink-0 ${activeTab === "shipping" ? "shipping-overview-tabs" : ""}`}
      aria-label={t("factory-production.factoryOverview")}
      data-testid="tabs-production-analytics"
    >
      {show("otw-tracking") && (
        <TabsTrigger value="otw-tracking" data-testid="tab-otw-tracking">
          <Truck className="me-1.5 h-4 w-4" /> {t("factory-production.otwTracking")}
        </TabsTrigger>
      )}
      {show("production") && (
        <TabsTrigger value="production" data-testid="tab-production">
          <FlaskConical className="me-1.5 h-4 w-4" /> {t("factory-production.production")}
        </TabsTrigger>
      )}
      {show("monthly-production") && (
        <TabsTrigger
          value="monthly-production"
          data-testid="tab-monthly-production"
          onPointerEnter={warmMonthlyProduction}
          onFocus={warmMonthlyProduction}
          onPointerDown={warmMonthlyProduction}
        >
          <BarChart3 className="me-1.5 h-4 w-4" /> {t("factory-production.monthlyProduction")}
        </TabsTrigger>
      )}
      {show("shipping") && (
        <TabsTrigger value="shipping" data-testid="tab-shipping">
          <Ship className="me-1.5 h-4 w-4" /> {t("factory-production.shipping")}
        </TabsTrigger>
      )}
      {show("sheets-sacks") && (
        <TabsTrigger
          value="sheets-sacks"
          data-testid="tab-sheets-sacks"
          onPointerEnter={warmSheetsAndSacks}
          onFocus={warmSheetsAndSacks}
          onPointerDown={warmSheetsAndSacks}
        >
          <Layers className="me-1.5 h-4 w-4" /> {t("factory-production.sheetsSacks")}
        </TabsTrigger>
      )}
      {show("sheets") && (
        <TabsTrigger value="sheets" data-testid="tab-sheets">
          <TableProperties className="me-1.5 h-4 w-4" /> {t("factory-production.sheets")}
        </TabsTrigger>
      )}
    </TabsList>
  );
  return (
    <div
      className={`flex h-full min-w-0 flex-col overflow-hidden ${activeTab === "shipping" ? "shipping-overview-shell" : ""}`}
    >
      <div
        className={
          activeTab === "shipping"
            ? "shipping-overview-header shrink-0 px-5 pt-5 pb-4"
            : cn("shrink-0 px-4 pt-4", PLAIN_HEADER_CLASS)
        }
      >
        <PageHeader
          title={t("factory-production.overview")}
          subtitle={t("factory-production.manufacturingOverviewOutputMet")}
          icon={
            activeTab === "shipping" ? (
              <span className="shipping-overview-icon">
                <Ship className="h-5 w-5" />
              </span>
            ) : undefined
          }
        />
      </div>
      {visibleTabs.length === 0 ? (
        <RestrictedTabsState />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value !== activeTab) setActiveTab(value as OverviewTab);
          }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {renderTableProperties()}

          {show("otw-tracking") && (
            <TabsContent value="otw-tracking" className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden">
              <FactoryOtwTrackingTab />
            </TabsContent>
          )}
          {show("production") && (
            <TabsContent
              value="production"
              className="mt-0 flex flex-1 flex-col gap-4 overflow-y-auto p-4 data-[state=inactive]:hidden"
            >
              <ProductionTabPanel report={report} />
            </TabsContent>
          )}
          {show("monthly-production") && <LoadingMonthlyProductionSection />}
          {show("shipping") && (
            <TabsContent value="shipping" className="mt-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden">
              <FactoryShippingContainers />
            </TabsContent>
          )}
          {show("sheets-sacks") && (
            <TabsContent
              value="sheets-sacks"
              className="mt-0 min-h-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden"
            >
              <Suspense
                fallback={<LoadingState title={t("factory-production.loadingSheetsAndSacks")} className="m-4" />}
              >
                <FactorySheetsAndSacks embedded />
              </Suspense>
            </TabsContent>
          )}
          {show("sheets") && (
            <TabsContent
              value="sheets"
              className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
            >
              <FactoryStatusBuilder />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

function getActiveTab(show: (tab: OverviewTab) => boolean, requestedTab: OverviewTab, visibleTabs: OverviewTab[]) {
  return show(requestedTab) ? requestedTab : show("production") ? "production" : visibleTabs[0];
}

function LoadingMonthlyProductionSection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <TabsContent
      value="monthly-production"
      className="mt-0 min-h-0 flex-1 overflow-y-auto p-4 data-[state=inactive]:hidden"
    >
      <Suspense fallback={<LoadingState title={t("factory-production.loadingMonthlyProduction")} className="m-4" />}>
        <FactoryMonthlyProductionMatrix embedded />
      </Suspense>
    </TabsContent>
  );
}
