import { interfaceLocale } from "@/lib/format/formatSettings";
import { CountryActivityKPI } from "@/components/CountryActivityKPI";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ErrorState } from "@/components/ui/page-state";
import {
  ArrowDownLeft,
  BarChart2,
  BookOpen,
  Boxes,
  CheckCircle2,
  ChevronDown,
  DollarSign,
  Factory,
  ReceiptText,
  Scale,
  TrendingUp,
  Truck,
  Zap,
} from "lucide-react";

import { PropertiesRentalCashReconciliation } from "./components/PropertiesRentalCashReconciliation";
import { DashboardFinancePanel } from "./components/DashboardFinancePanel";
import { DashboardKPICard } from "./components/DashboardKPICard";
import { FactoryProductionPanel } from "./components/FactoryProductionPanel";
import { useDashboard } from "./useDashboard";
import { getGreeting } from "./utils";
import { DashboardCycleBreakdownPanel } from "./DashboardCycleBreakdownPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog, dashboardText } from "@/i18n/catalog/dashboard";

export default function Dashboard() {
  const { t } = useModuleTranslation(dashboardCatalog);
  const dashboard = useDashboard();
  const {
    selectedCompany,
    formatAmount,
    appMode,
    modePrefix,
    setLocation,
    isFactoryMode,
    isViewer,
    importCycleExpanded,
    setImportCycleExpanded,
    profitData,
    incomeStatus,
    isLoading,
    isError,
    refetchProfit,
    importCycleData,
    importCycleIsError,
    importCycleIsLoading,
  } = dashboard;
  const isProperties = appMode === "properties";
  const go = (path: string) => setLocation(isProperties ? "/properties" + path : path);

  const renderDashboardState = () =>
    isError || isLoading ? "neutral" : (profitData?.netPosition ?? 0) >= 0 ? "positive" : "negative";
  const renderFactoryKpi = () =>
    !isFactoryMode && (
      <DashboardKPICard
        title={t("dashboard.totalIncome")}
        value={
          incomeStatus === "loading"
            ? "Loading..."
            : incomeStatus === "ready" && profitData
              ? formatAmount(profitData.totalIncome)
              : t("dashboard.unavailable")
        }
        change={t("dashboard.allIncomeAccountsCombined")}
        changeType={incomeStatus === "ready" ? "positive" : "neutral"}
        icon={DollarSign}
        stripeClass=" bg-chart-2  "
        iconBgClass="bg-chart-2/15"
        iconFgClass="text-chart-2"
        onClick={() => setLocation(isProperties ? "/properties/net-position-details" : "/sales-report")}
        testId="kpi-total-income"
      />
    );
  const resolveValue = () =>
    isLoading
      ? "Loading..."
      : isError || !profitData
        ? t("dashboard.unavailable")
        : formatAmount(profitData.netPosition);
  const renderDropdownMenuSeparator = () =>
    !isFactoryMode ? (
      <>
        <DropdownMenuItem onClick={() => go("/vouchers?type=payment")} data-testid="quick-action-payment">
          <ReceiptText className="h-4 w-4 me-2" />
          {t("dashboard.newPayment")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/vouchers?type=receipt")} data-testid="quick-action-receipt">
          <ArrowDownLeft className="h-4 w-4 me-2" />
          {t("dashboard.newReceipt")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/vouchers?type=journal")} data-testid="quick-action-journal">
          <BookOpen className="h-4 w-4 me-2" />
          {t("dashboard.newJournal")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {!isProperties && (
          <DropdownMenuItem onClick={() => setLocation("/sales-report")} data-testid="quick-action-reports">
            <BarChart2 className="h-4 w-4 me-2" />
            {t("dashboard.salesReport")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => setLocation(isProperties ? "/properties/stock" : "/location-inventory")}
          data-testid="quick-action-inventory"
        >
          <Boxes className="h-4 w-4 me-2" />
          {t("dashboard.inventory")}
        </DropdownMenuItem>
      </>
    ) : (
      <>
        <DropdownMenuItem onClick={() => setLocation("/factory/press-bale")} data-testid="quick-action-press-bale">
          <Factory className="h-4 w-4 me-2" />
          {t("dashboard.pressBale")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setLocation("/factory/stock-adjustment")} data-testid="quick-action-stock-adj">
          <Scale className="h-4 w-4 me-2" />
          {t("dashboard.stockAdjustment")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => setLocation("/factory/location-inventory")}
          data-testid="quick-action-factory-inventory"
        >
          <Boxes className="h-4 w-4 me-2" />
          {t("dashboard.inventory")}
        </DropdownMenuItem>
      </>
    );
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ── Page header ── */}
      {renderPageHeader(isFactoryMode)}

      {/* ── Net-profit error banner (non-fatal) ── */}
      {isError && (
        <ErrorState
          title={t("dashboard.someFinancialData")}
          description={t("dashboard.figuresMayIncomplete")}
          actionLabel={t("dashboard.retryFinancialData")}
          onAction={() => void refetchProfit()}
          className="border-destructive/30"
        />
      )}

      {/* ── Greeting banner ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 -mt-2 px-0.5">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{getGreeting()}</span>
          {selectedCompany?.name ? ` · ${selectedCompany.name}` : ""}
        </p>
        <TodayLine />
      </div>
      {/* ── Quick Actions dropdown ── */}
      {!isViewer && (
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" data-testid="button-quick-actions">
                <Zap className="h-3.5 w-3.5 me-1.5" />
                {t("dashboard.quickActions")}
                <ChevronDown className="h-3.5 w-3.5 ms-1.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">{renderDropdownMenuSeparator()}</DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {/* ── Top KPI row ── */}
      <div className={gridColumns(isFactoryMode)}>
        {renderFactoryKpi()}
        <DashboardKPICard
          title={t("dashboard.netPosition")}
          value={resolveValue()}
          change={
            isError
              ? t("dashboard.financialSummaryIncomplete")
              : profitData?.netPositionLabel || t("dashboard.whatWeHaveMinusOwe")
          }
          changeType={renderDashboardState()}
          icon={TrendingUp}
          stripeClass={(profitData?.netPosition ?? 0) >= 0 ? " bg-chart-2  " : " bg-destructive  "}
          iconBgClass={(profitData?.netPosition ?? 0) >= 0 ? "bg-chart-2/15" : "bg-destructive/15"}
          iconFgClass={(profitData?.netPosition ?? 0) >= 0 ? "text-chart-2" : "text-destructive"}
          onClick={() =>
            setLocation(
              modePrefix === ""
                ? "/net-position-details"
                : appMode === "properties"
                  ? "/properties/net-position-details"
                  : `${modePrefix}/net-position`
            )
          }
          testId="kpi-net-position"
        />
        {renderImportCycleBalance(importCycleIsError, importCycleIsLoading, formatAmount, setImportCycleExpanded)}
      </div>

      {isProperties && selectedCompany?.id === 13 && selectedCompany.companyType === "properties" && (
        <PropertiesRentalCashReconciliation companyId={selectedCompany.id} go={go} />
      )}

      {/* ── Import Cycle Breakdown (expandable, only when imbalanced) ── */}
      {importCycleData && importCycleExpanded && (
        <DashboardCycleBreakdownPanel
          setImportCycleExpanded={setImportCycleExpanded}
          importCycleData={importCycleData}
          formatAmount={formatAmount}
        />
      )}

      {/* ── Country Activity KPI (expandable) ── */}
      {!isFactoryMode && <CountryActivityKPI />}

      {/* ── Main content area: 2-col on XL ── */}
      <DashboardFinancePanel dashboard={dashboard} />

      <FactoryProductionPanel dashboard={dashboard} />
    </div>
  );
}

function TodayLine() {
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      {new Date().toLocaleDateString(interfaceLocale(), {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })}
    </p>
  );
}

function renderImportCycleBalance(
  importCycleIsError: boolean,
  importCycleIsLoading: boolean,
  formatAmount: (
    amount: number | string | null | undefined,
    currency?: import("../../contexts/CurrencyContextValueProvider").Currency
  ) => string,
  setImportCycleExpanded: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    <DashboardKPICard
      title={dashboardText("dashboard.importCycleBalance")}
      value={
        importCycleIsError
          ? dashboardText("dashboard.unavailable")
          : importCycleIsLoading
            ? "Loading..."
            : formatAmount(0)
      }
      change={
        importCycleIsError
          ? dashboardText("dashboard.couldNotLoadCycle")
          : importCycleIsLoading
            ? ""
            : dashboardText("dashboard.balancedTemporaryDisplayClick")
      }
      changeType={importCycleIsError ? "neutral" : "positive"}
      icon={importCycleIsError ? Truck : CheckCircle2}
      stripeClass=" bg-chart-2  "
      iconBgClass="bg-chart-2/15"
      iconFgClass="text-chart-2"
      onClick={!importCycleIsError && !importCycleIsLoading ? () => setImportCycleExpanded((v) => !v) : undefined}
      testId="kpi-import-cycle-balance"
    />
  );
}

function renderPageHeader(isFactoryMode: boolean) {
  return (
    <PageHeader
      title={isFactoryMode ? dashboardText("dashboard.factoryDashboard") : dashboardText("dashboard.dashboard")}
      subtitle={
        isFactoryMode
          ? dashboardText("dashboard.todaySFactoryFloor")
          : dashboardText("dashboard.businessPerformanceAtA")
      }
      showHomeButton={false}
    />
  );
}

function gridColumns(isFactoryMode: boolean) {
  return cn("grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4", !isFactoryMode ? "lg:grid-cols-3" : "lg:grid-cols-2");
}
