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

export default function Dashboard() {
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

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ── Page header ── */}
      {renderPageHeader(isFactoryMode)}

      {/* ── Net-profit error banner (non-fatal) ── */}
      {isError && (
        <ErrorState
          title="Some financial data is unavailable"
          description="Figures may be incomplete. Retry the financial summary without losing the rest of the dashboard."
          actionLabel="Retry financial data"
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
        <p className="text-xs text-muted-foreground tabular-nums">
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </p>
      </div>

      {/* ── Quick Actions dropdown ── */}
      {!isViewer && (
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" data-testid="button-quick-actions">
                <Zap className="h-3.5 w-3.5 me-1.5" />
                Quick Actions
                <ChevronDown className="h-3.5 w-3.5 ms-1.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {!isFactoryMode ? (
                <>
                  <DropdownMenuItem onClick={() => go("/vouchers?type=payment")} data-testid="quick-action-payment">
                    <ReceiptText className="h-4 w-4 me-2" />
                    New Payment
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => go("/vouchers?type=receipt")} data-testid="quick-action-receipt">
                    <ArrowDownLeft className="h-4 w-4 me-2" />
                    New Receipt
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => go("/vouchers?type=journal")} data-testid="quick-action-journal">
                    <BookOpen className="h-4 w-4 me-2" />
                    New Journal
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {!isProperties && (
                    <DropdownMenuItem onClick={() => setLocation("/sales-report")} data-testid="quick-action-reports">
                      <BarChart2 className="h-4 w-4 me-2" />
                      Sales Report
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => setLocation(isProperties ? "/properties/stock" : "/location-inventory")}
                    data-testid="quick-action-inventory"
                  >
                    <Boxes className="h-4 w-4 me-2" />
                    Inventory
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem
                    onClick={() => setLocation("/factory/press-bale")}
                    data-testid="quick-action-press-bale"
                  >
                    <Factory className="h-4 w-4 me-2" />
                    Press Bale
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setLocation("/factory/stock-adjustment")}
                    data-testid="quick-action-stock-adj"
                  >
                    <Scale className="h-4 w-4 me-2" />
                    Stock Adjustment
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setLocation("/factory/location-inventory")}
                    data-testid="quick-action-factory-inventory"
                  >
                    <Boxes className="h-4 w-4 me-2" />
                    Inventory
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {/* ── Top KPI row ── */}
      <div
        className={cn(
          "grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4",
          !isFactoryMode ? "lg:grid-cols-3" : "lg:grid-cols-2"
        )}
      >
        {!isFactoryMode && (
          <DashboardKPICard
            title="Total Income"
            value={
              incomeStatus === "loading"
                ? "Loading..."
                : incomeStatus === "ready" && profitData
                  ? formatAmount(profitData.totalIncome)
                  : "Unavailable"
            }
            change="All income accounts combined"
            changeType={incomeStatus === "ready" ? "positive" : "neutral"}
            icon={DollarSign}
            stripeClass=" bg-chart-2  "
            iconBgClass="bg-chart-2/15"
            iconFgClass="text-chart-2"
            onClick={() => setLocation(isProperties ? "/properties/net-position-details" : "/sales-report")}
            testId="kpi-total-income"
          />
        )}
        <DashboardKPICard
          title="Net Position"
          value={
            isLoading ? "Loading..." : isError || !profitData ? "Unavailable" : formatAmount(profitData.netPosition)
          }
          change={
            isError ? "Financial summary incomplete" : profitData?.netPositionLabel || "What we have minus what we owe"
          }
          changeType={isError || isLoading ? "neutral" : (profitData?.netPosition ?? 0) >= 0 ? "positive" : "negative"}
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
      title="Import Cycle Balance"
      value={importCycleIsError ? "Unavailable" : importCycleIsLoading ? "Loading..." : formatAmount(0)}
      change={
        importCycleIsError
          ? "Could not load cycle data"
          : importCycleIsLoading
            ? ""
            : "Balanced (temporary display — click to see actual balance)"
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
      title={isFactoryMode ? "Factory Dashboard" : "Dashboard"}
      subtitle={isFactoryMode ? "Today's factory floor overview" : "Business performance at a glance"}
      showHomeButton={false}
    />
  );
}
