import { formatWeekdayDate } from "@/lib/format";
import { CountryActivityKPI } from "@/components/CountryActivityKPI";
import { PageHeader } from "@/components/PageHeader";
import { PLAIN_HEADER_CLASS } from "@/components/pageLook";
import { ErrorState } from "@/components/ui/page-state";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

import { DashboardCash } from "./components/DashboardCash";
import { DashboardFinancePanel } from "./components/DashboardFinancePanel";
import { DashboardOverview } from "./components/DashboardOverview";
import { DashboardQuickActions } from "./components/DashboardQuickActions";
import { FactoryProductionPanel } from "./components/FactoryProductionPanel";
import { PropertiesRentalCashReconciliation } from "./components/PropertiesRentalCashReconciliation";
import { DashboardCycleBreakdownPanel } from "./DashboardCycleBreakdownPanel";
import { useDashboard } from "./useDashboard";
import { getGreeting } from "./utils";

export default function Dashboard() {
  const { t } = useModuleTranslation(dashboardCatalog);
  const dashboard = useDashboard();
  const { selectedCompany, appMode, setLocation, isFactoryMode, importCycleData } = dashboard;
  const isProperties = appMode === "properties";

  return (
    <div className={cn("space-y-4 sm:space-y-6", PLAIN_HEADER_CLASS)}>
      <PageHeader
        title={t(isFactoryMode ? "dashboard.factoryDashboard" : "dashboard.dashboard")}
        meta={<GreetingLine company={selectedCompany?.name} />}
        showHomeButton={false}
      >
        {!dashboard.isViewer && <DashboardQuickActions dashboard={dashboard} />}
      </PageHeader>

      {/* Not fatal: the rest of the dashboard stays usable. */}
      {dashboard.isError && (
        <ErrorState
          title={t("dashboard.someFinancialData")}
          description={t("dashboard.figuresMayIncomplete")}
          actionLabel={t("dashboard.retryFinancialData")}
          onAction={() => void dashboard.refetchProfit()}
          className="border-destructive/30"
        />
      )}

      <DashboardOverview dashboard={dashboard} />

      {importCycleData && dashboard.importCycleExpanded && (
        <DashboardCycleBreakdownPanel
          setImportCycleExpanded={dashboard.setImportCycleExpanded}
          importCycleData={importCycleData}
          formatAmount={dashboard.formatAmount}
        />
      )}

      {isProperties && selectedCompany?.id === 13 && selectedCompany.companyType === "properties" && (
        <PropertiesRentalCashReconciliation
          companyId={selectedCompany.id}
          go={(path) => setLocation("/properties" + path)}
        />
      )}

      {!isFactoryMode && <DashboardCash dashboard={dashboard} />}
      <DashboardFinancePanel dashboard={dashboard} />
      {!isFactoryMode && <CountryActivityKPI />}
      <FactoryProductionPanel dashboard={dashboard} />
    </div>
  );
}

function GreetingLine({ company }: { company: string | undefined }) {
  return (
    <>
      <span className="font-medium text-foreground">{getGreeting()}</span>
      {company && <span className="max-sm:hidden">· {company}</span>}
      <span className="max-sm:hidden" aria-hidden="true">
        ·
      </span>
      <span className="tabular-nums max-sm:basis-full">{formatWeekdayDate(new Date(), "long")}</span>
    </>
  );
}
