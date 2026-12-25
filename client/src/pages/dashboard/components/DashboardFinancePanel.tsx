import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { useDashboardFinancePanelState, type DashboardFinancePanelProps } from "./useDashboardFinancePanelState";
import { DashboardFinancePanelSection } from "./DashboardFinancePanelSection";
import { LoadingState } from "@/components/ui/page-state";
import { DashboardFinancePanelContent } from "./DashboardFinancePanelContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog, DashboardMessage } from "@/i18n/catalog/dashboard";

export function DashboardFinancePanel(props: DashboardFinancePanelProps) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const {
    addAccountMutation,
    addPayableAccountMutation,
    allAccounts,
    appMode,
    availableCashAccounts,
    availablePayableAccounts,
    cashAccountsError,
    cashComboboxOpen,
    dashboardPayableAccounts,
    displayedCashAccounts,
    dragCashRef,
    dragPayableRef,
    formatAmount,
    formatCashAmount,
    handleCashDrop,
    handlePayableDrop,
    isAddDialogOpen,
    isAddPayableDialogOpen,
    isFactoryMode,
    isLoading,
    isViewer,
    modePrefix,
    netCashPosition,
    payableAccountsError,
    payableComboboxOpen,
    profitData,
    removeAccountMutation,
    removePayableAccountMutation,
    selectedAccountId,
    selectedPayableAccountId,
    setCashComboboxOpen,
    setIsAddDialogOpen,
    setIsAddPayableDialogOpen,
    setLocation,
    setPayableComboboxOpen,
    setSelectedAccountId,
    setSelectedPayableAccountId,
    totalAvailable,
    totalPayable,
  } = useDashboardFinancePanelState(props);

  return (
    <div className={cn("grid gap-4 sm:gap-6", !isFactoryMode ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1")}>
      {/* ── Net Position Breakdown ── */}
      <Card className="p-4 sm:p-6">
        {renderButtonNetPositionDetail(setLocation, modePrefix, appMode)}

        {!isLoading &&
          !props.dashboard.isError &&
          profitData &&
          (() => {
            const total = (profitData.forUsTotal ?? 0) + (profitData.onUsTotal ?? 0);
            const assetsPct = total > 0 ? Math.round(((profitData.forUsTotal ?? 0) / total) * 100) : 50;
            return (
              <div className="mb-4">
                <div className="flex justify-between text-xs font-medium mb-1.5">
                  <span className="text-chart-2">{tNode("dashboard.assets", { assetsPct })}</span>
                  <span className="text-destructive">{tNode("dashboard.liabilities", { value: 100 - assetsPct })}</span>
                </div>
                <div className="h-2 rounded-full bg-destructive/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-chart-2 transition-all duration-700"
                    style={{ width: `${assetsPct}%` }}
                  />
                </div>
              </div>
            );
          })()}

        {profitData?.currency?.totalsProvisional && (
          <div
            className="mb-4 rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground"
            role="status"
            data-testid="net-position-currency-warning"
          >
            {tNode("dashboard.netPositionProvisional", {
              count: Number(profitData.currency.unresolvedLegacyEntryCount),
              unresolvedLegacyEntryCount: profitData.currency.unresolvedLegacyEntryCount,
            })}
          </div>
        )}
        <NativeCurrencyBalances profitData={profitData} />

        {isLoading ? (
          <LoadingState className="h-[200px] min-h-0" />
        ) : props.dashboard.isError || !profitData ? (
          <p className="py-8 text-center text-sm text-muted-foreground" role="status">
            {t("dashboard.netPositionUnavailable")}
          </p>
        ) : (
          <DashboardFinancePanelContent
            formatAmount={formatAmount}
            isFactoryMode={isFactoryMode}
            profitData={profitData}
          />
        )}
      </Card>

      {/* ── Available & To Pay — ERP only ── */}
      {!isFactoryMode && (
        <Card className="p-0 overflow-hidden">
          {/* Summary bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-x border-b">
            <div className="p-4 sm:p-5 text-center bg-chart-2/5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-chart-2/70 mb-1">
                {uiLabel("available")}
              </p>
              <p className="text-xl sm:text-2xl font-bold font-mono text-chart-2" data-testid="text-total-available">
                {formatCashAmount(totalAvailable)}
              </p>
            </div>
            <div className="p-4 sm:p-5 text-center bg-destructive/5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-destructive/70 mb-1">
                {t("dashboard.pay")}
              </p>
              <p className="text-xl sm:text-2xl font-bold font-mono text-destructive" data-testid="text-total-payable">
                {formatCashAmount(totalPayable)}
              </p>
            </div>
            <div className={cn("p-4 sm:p-5 text-center", netCashPosition >= 0 ? "bg-chart-2/5" : "bg-destructive/5")}>
              <NetNote netCashPosition={netCashPosition} />
              <p
                className={cn(
                  "text-xl sm:text-2xl font-bold font-mono",
                  netCashPosition >= 0 ? "text-chart-2" : "text-destructive"
                )}
                data-testid="text-net-position"
              >
                {formatCashAmount(netCashPosition)}
              </p>
            </div>
          </div>

          {/* Two-col interior on lg */}
          <DashboardFinancePanelSection
            addAccountMutation={addAccountMutation}
            addPayableAccountMutation={addPayableAccountMutation}
            allAccounts={allAccounts}
            availableCashAccounts={availableCashAccounts}
            availablePayableAccounts={availablePayableAccounts}
            cashAccountsError={cashAccountsError}
            cashComboboxOpen={cashComboboxOpen}
            dashboardPayableAccounts={dashboardPayableAccounts}
            displayedCashAccounts={displayedCashAccounts}
            dragCashRef={dragCashRef}
            dragPayableRef={dragPayableRef}
            formatCashAmount={formatCashAmount}
            handleCashDrop={handleCashDrop}
            handlePayableDrop={handlePayableDrop}
            isAddDialogOpen={isAddDialogOpen}
            isAddPayableDialogOpen={isAddPayableDialogOpen}
            isViewer={isViewer}
            payableAccountsError={payableAccountsError}
            payableComboboxOpen={payableComboboxOpen}
            removeAccountMutation={removeAccountMutation}
            removePayableAccountMutation={removePayableAccountMutation}
            selectedAccountId={selectedAccountId}
            selectedPayableAccountId={selectedPayableAccountId}
            setCashComboboxOpen={setCashComboboxOpen}
            setIsAddDialogOpen={setIsAddDialogOpen}
            setIsAddPayableDialogOpen={setIsAddPayableDialogOpen}
            setPayableComboboxOpen={setPayableComboboxOpen}
            setSelectedAccountId={setSelectedAccountId}
            setSelectedPayableAccountId={setSelectedPayableAccountId}
            totalAvailable={totalAvailable}
            totalPayable={totalPayable}
          />
        </Card>
      )}
    </div>
  );
}

function NetNote({
  netCashPosition,
}: {
  netCashPosition: ReturnType<typeof useDashboardFinancePanelState>["netCashPosition"];
}) {
  return (
    <p
      className={cn(
        "text-[11px] font-semibold uppercase tracking-wider mb-1",
        netCashPosition >= 0 ? "text-chart-2/70" : "text-destructive/70"
      )}
    >
      {uiLabel("net")}
    </p>
  );
}

function renderButtonNetPositionDetail(
  setLocation: ReturnType<typeof useDashboardFinancePanelState>["setLocation"],
  modePrefix: string,
  appMode: ReturnType<typeof useDashboardFinancePanelState>["appMode"]
) {
  return (
    <div className="flex items-center justify-between mb-5">
      <h3 className="text-base font-semibold ps-3 border-s-[3px] border-primary">
        <DashboardMessage k="dashboard.netPositionBreakdown" />
      </h3>
      <button
        onClick={() =>
          setLocation(
            modePrefix === ""
              ? "/net-position-details"
              : appMode === "properties"
                ? "/properties/net-position-details"
                : `${modePrefix}/net-position`
          )
        }
        className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
        data-testid="button-net-position-detail"
      >
        <DashboardMessage k="dashboard.fullBreakdown" />
        <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />
      </button>
    </div>
  );
}

function NativeCurrencyBalances({ profitData }: Pick<ReturnType<typeof useDashboardFinancePanelState>, "profitData">) {
  const { t } = useModuleTranslation(dashboardCatalog);
  if (!profitData?.currency || !Object.keys(profitData.currency.nativeDebitByCurrency).length) return null;
  return (
    <div
      className="mb-4 rounded-md border border-border/60 bg-muted/20 px-3 py-2"
      data-testid="net-position-currency-summary"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold">{t("dashboard.nativeCurrency")}</span>
        <span className="text-[11px] text-muted-foreground">{profitData.currency.rateConvention}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono">
        {Object.entries(profitData.currency.nativeDebitByCurrency).map(([currency, amount]) => (
          <span key={currency}>
            {currency} {amount}
          </span>
        ))}
      </div>
    </div>
  );
}
