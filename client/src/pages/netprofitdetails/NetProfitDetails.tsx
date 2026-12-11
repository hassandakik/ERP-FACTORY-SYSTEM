import { differencePositionMoney } from "@shared/netPositionPeriodMovement";
import { useState } from "react";
import { GC_LSHI_MOVEMENT_COMPANY_ID } from "@shared/gcLshiMovement";
import { GcLshiMovementRow, useGcLshiMovement } from "./GcLshiMovementRow";
import { getErpNetPositionAdjustments } from "./erpNetPositionAdjustments";
import type { ReactNode } from "react";
import { ErpInventoryReconciliation } from "./ErpInventoryReconciliation";
import { useCompany } from "@/contexts/CompanyContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { ErpNetPositionSalesProfit } from "./ErpNetPositionSalesProfit";
import { ErpOperatingReconciliation } from "./ErpOperatingReconciliation";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { TrendingUp } from "lucide-react";
import { SidePanel } from "./NetPositionSidePanel";
import { FxHistoryDialog } from "@/components/netposition/FxHistoryDialog";
import { useNetProfitDetailsState } from "./useNetProfitDetailsState";
import { NetProfitDetailsPageHeaderSection, NetProfitDetailsSection } from "./NetProfitDetailsPageHeaderSection";
import { NetProfitFormulaCard } from "./NetProfitFormulaCard";
import { ErpCustomNetPositionView } from "./ErpCustomNetPositionView";
import { API } from "@/lib/api/endpoints";

function useNetProfitReportAccess() {
  const { selectedCompany } = useCompany();
  const { data: currentUser, isPending: isUserPending } = useQuery<{ role?: string; currentRole?: string; id: string }>(
    {
      queryKey: [API.auth.me.path],
    }
  );
  const isDeveloperMode =
    (currentUser?.currentRole ?? selectedCompany?.role ?? currentUser?.role ?? "") === "Developer";
  return { selectedCompany, isDeveloperMode, roleReady: !isUserPending };
}

export default function NetProfitDetails() {
  const { selectedCompany, isDeveloperMode, roleReady } = useNetProfitReportAccess();
  const {
    accountOrder,
    clearDates,
    data,
    displayLayout,
    downloadExcel,
    error,
    formatAmount,
    fromDate,
    fxHistorySide,
    isFiltered,
    isPending,
    isFetching,
    orderActions,
    period,
    refetch,
    sendWhatsApp,
    setFxHistorySide,
    setPeriod,
    toDate,
  } = useNetProfitDetailsState(selectedCompany?.id, isDeveloperMode || selectedCompany?.id === 8, roleReady);

  const gcMovement = useGcLshiMovement(
    selectedCompany?.id,
    selectedCompany?.companyType === "erp" && selectedCompany.id === GC_LSHI_MOVEMENT_COMPANY_ID && roleReady,
    toDate,
    fromDate
  );
  const queryClient = useQueryClient();
  const refreshReport = () => {
    const comparisonQueries = {
      predicate: ({ queryKey: [url, company] }: { queryKey: readonly unknown[] }) =>
        company === selectedCompany?.id && typeof url === "string" &&
        (url.startsWith("/api/reports/net-profit-statement/indirect-expenses?") || url.startsWith("/api/sales-report/summary?")),
    };
    queryClient.removeQueries({ ...comparisonQueries, type: "inactive" });
    void queryClient.invalidateQueries(comparisonQueries);
    void gcMovement.refetch();
    return refetch();
  };

  const [showProfitComparison, setShowProfitComparison] = useState(false);
  const [bulkGroups, setBulkGroups] = useState<{ companyId: number | undefined; open: boolean }>();
  const expansion = bulkGroups?.companyId === selectedCompany?.id ? bulkGroups : undefined;

  const reportError = error && (
    <ErrorState
      title="Could not load net position details"
      description={data ? "Showing the last loaded net position for this period." : error.message}
      actionLabel="Retry"
      onAction={() => void refreshReport()}
      actionPending={isFetching}
    />
  );
  const reportControls = (
    <>
      <NetProfitDetailsPageHeaderSection
        downloadExcel={downloadExcel}
        fromDate={fromDate}
        refetch={refreshReport}
        sendWhatsApp={sendWhatsApp}
        toDate={toDate}
      />

      <NetProfitDetailsSection clearDates={clearDates} isFiltered={isFiltered} period={period} setPeriod={setPeriod} />
    </>
  );

  if (!data) {
    return (
      <div className="space-y-5 w-full sm:p-4 md:p-6">
        {reportControls}
        {isPending ? (
          <LoadingState title="Loading net position details…" />
        ) : (
          reportError || <EmptyState title="No net position details available" />
        )}
      </div>
    );
  }

  const { adjustment, gcAvailable, onUsTotal, netPos, netPositionLabel, rows } =
    getErpNetPositionAdjustments(data, gcMovement.result?.netPayableUsd, fromDate);
  const { forUsTotal } = data;
  const isPositive = netPos >= 0;
  const adjustedReport = {
    ...data,
    onUsTotal,
    netPosition: netPos,
    netPositionLabel,
    onUs: {
      ...data.onUs,
      total: onUsTotal,
      accounts: [...data.onUs.accounts, ...rows],
    },
  };
  const reportedFx = differencePositionMoney(
    adjustedReport.forUs.accounts.find(({ code }) => code === "FX_UNREALIZED_GAIN")?.value ?? 0,
    adjustedReport.onUs.accounts.find(({ code }) => code === "FX_UNREALIZED_LOSS")?.value ?? 0,
  );
  const zambiaAdjustments = selectedCompany?.id === 19 && selectedCompany.companyType === "erp" ? {
    accessCash: data.income.accounts.find(({ code }) => code === "ACCCAS")?.value ?? 0,
    postedSales: data.income.accounts.find(({ code }) => code === "SALES")?.value,
    unrealizedFx: reportedFx,
  } : undefined;
  const grandTotal = forUsTotal + onUsTotal;
  const assetPct = grandTotal > 0 ? (forUsTotal / grandTotal) * 100 : 50;
  const nativeCurrencies = Object.keys(data.currency?.nativeDebitByCurrency ?? {});
  const hasSpPosProfitBaseline = Boolean(data.spPosProfitBaselineDate);
  const showPartnerEquity = selectedCompany?.companyType === "supplier_partner";

  const beira = selectedCompany?.id === 7 && selectedCompany.companyType === "erp";
  const showPositionComparison = showsErpPositionComparison(selectedCompany) ||
    (selectedCompany?.id === 8 && selectedCompany.companyType === "erp");
  const historicalStockDate = "2026-09-14";
  // These rows document the completed Beira audit. They are not journal entries.
  const historicalStockDifference = beira &&
    (!fromDate || fromDate <= historicalStockDate) && (!toDate || toDate >= historicalStockDate)
    ? 114.66
    : 0;
  const beiraAllTimeEvidence = beira && !fromDate && !toDate ? [
    { label: "Offload allocation rounding · TLLU7562412", value: 0.09 },
    { label: "Stock value difference · HS0173 and HS0085", value: 0.02 },
    { label: "Sales cost field difference · six lines", value: -29.97 },
  ] : [];

  const adjustmentMemo = (
    <div className="rounded-md border px-3 py-2 text-sm" data-testid="stock-adjustment-net-position">
      {adjustment !== 0 ? <>
      <div className="flex items-center justify-between gap-2">
        <span>Stock Adjustment ({adjustment < 0 ? "Loss" : "Gain"})</span>
        <span
          className={`font-mono tabular-nums font-medium ${adjustment < 0 ? "text-destructive" : "text-success-soft-foreground"}`}
        >
          {formatAmount(Math.abs(adjustment))}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {fromDate ? "Selected-period movement on or after Dec 10, 2026" : "Net movement from Dec 10, 2026"}, already
        reflected in stock value. Not added separately to either side of Net Position.
      </p>
      </> : <span>Stock Adjustment</span>}
      {historicalStockDifference !== 0 && (
        <div className="mt-2">
          <div className="flex items-center justify-between gap-2">
            <span>Historical stock difference</span>
            <span className="font-mono tabular-nums font-medium">{formatAmount(historicalStockDifference)}</span>
          </div>
          <p className="text-xs text-muted-foreground">Beira stock snapshot, September 14, 2026. Included in stock value.</p>
        </div>
      )}
      {beiraAllTimeEvidence.length > 0 && (
        <div className="mt-2 space-y-1">
          <dl aria-label="Beira stock reconciliation">
            {beiraAllTimeEvidence.map(({ label, value }) => (
            <div className="flex items-center justify-between gap-2" key={label}>
              <dt>{label}</dt>
              <dd className="font-mono tabular-nums">{value > 0 ? "+" : ""}{formatAmount(value)}</dd>
            </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">Verified against Beira records on December 11, 2026.</p>
        </div>
      )}
    </div>
  );

  const assetsPanel = (informationalGroup?: ReactNode) => (
    <SidePanel
      id="assets"
      onFxClick={setFxHistorySide}
      title="What We Have"
      subtitle={`${data?.forUs.accounts?.length || 0} asset accounts`}
      side="asset"
      total={forUsTotal}
      accounts={data?.forUs.accounts || []}
      formatAmount={formatAmount}
      displayLayout={displayLayout}
      orderActions={orderActions}
      groupExpansion={expansion}
      informationalGroup={
        adjustment !== 0 || historicalStockDifference !== 0 ? (
          <>
            {adjustmentMemo}
            {informationalGroup}
          </>
        ) : (
          informationalGroup
        )
      }
    />
  );
  const showGcMovement = gcMovement.visible;
  const liabilitiesPanel = (informationalGroup?: ReactNode) => (
    <SidePanel
      id="liabilities"
      onFxClick={setFxHistorySide}
      title="What We Owe"
      subtitle={`${data?.onUs.accounts?.length || 0} liability accounts`}
      side="liability"
      total={onUsTotal}
      accounts={data?.onUs.accounts || []}
      formatAmount={formatAmount}
      displayLayout={displayLayout}
      orderActions={orderActions}
      groupExpansion={expansion}
      informationalGroup={
        showGcMovement ? (
          <>
            {showGcMovement && <GcLshiMovementRow result={gcMovement.result} isPending={gcMovement.isPending} fromDate={fromDate} />}
            {informationalGroup}
          </>
        ) : (
          informationalGroup
        )
      }
    />
  );

  return (
    <div className="space-y-5 w-full sm:p-4 md:p-6">
      {reportControls}
      {reportError}
      {data && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setFxHistorySide("gain")}>
            FX Gain & Loss
          </Button>
        </div>
      )}

      {/* Only provisional totals need the warning; resolved historical rates are not news. */}
      {data?.currency?.totalsProvisional && (
        <Card className="border-warning-soft-border bg-warning-soft" data-testid="net-position-currency-context">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm font-semibold">Currency context</p>
              <Badge variant={data.currency.totalsProvisional ? "outline" : "secondary"}>
                {data.currency.totalsProvisional ? "Provisional" : "Historical rates resolved"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Native balances remain separate; historical base values use the {data.currency.rateConvention} convention.
            </p>
            {nativeCurrencies.length > 0 && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono">
                {nativeCurrencies.map((currency) => (
                  <span key={currency}>
                    {currency} debit {data.currency?.nativeDebitByCurrency[currency]}
                  </span>
                ))}
              </div>
            )}
            {data.currency.totalsProvisional && (
              <p className="text-xs text-warning-soft-foreground" role="status">
                {data.currency.unresolvedLegacyEntryCount} legacy foreign-currency entries remain unresolved and are
                excluded from reliable base totals.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {showGcMovement && !gcAvailable && (
        <p role="status" className="text-xs text-warning-soft-foreground">
          {gcMovement.isPending ? "Loading GC–LSHI voucher details." : "GC–LSHI voucher details unavailable; the server report already includes the posted payable."}
        </p>
      )}
      {/* ── Summary hero ── */}
      <NetProfitFormulaCard
        formatAmount={formatAmount}
        forUsTotal={forUsTotal}
        data={adjustedReport}
        onUsTotal={onUsTotal}
        isPositive={isPositive}
        netPos={netPos}
        assetPct={assetPct}
        showBalanceCalculation={showPositionComparison}
      />

      {roleReady && selectedCompany?.companyType === "erp" && (
        showPositionComparison ? (
          <details
            className="space-y-2"
            onToggle={(event) => setShowProfitComparison(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium">Reconcile profit to Net Position</summary>
            {showProfitComparison && (
              <ErpNetPositionSalesProfit
                companyId={selectedCompany.id}
                fromDate={fromDate}
                toDate={toDate}
                reconciliation={{
                  whatWeHave: forUsTotal,
                  whatWeOwe: onUsTotal,
                  zambiaAdjustments,
                  kinshasa: selectedCompany.id === 8 ? {
                    accessCash: data.income.accounts.find(({ code }) => code === "ACCCAS")?.value ?? 0,
                    salesReturns: data.income.accounts.find(({ code }) => code === "SALES-RETURNS")?.value ?? 0,
                    postedSales: data.income.accounts.find(({ code }) => code === "SALES_REV")?.value ?? 0,
                    exactCost: data.erpReconciliation?.salesInventoryCost,
                  } : undefined,
                  jnahIncome: selectedCompany.id === 17 ? {
                    accessMoney: data.income.accounts.find(({ code }) => code === "ACCMON")?.value ?? 0,
                    salesReturns: data.income.accounts.find(({ code }) => code === "SALES-RETURNS")?.value ?? 0,
                  } : undefined,
                  mali: selectedCompany.id === 9 ? { ledgerBasis: data.maliLedgerBasis } : undefined,
                  historicalStockDifference,
                  auditedStockDifferences: beiraAllTimeEvidence,
                  assets: adjustedReport.forUs.breakdown,
                  liabilities: adjustedReport.onUs.breakdown,
                  beiraBasis: data.beiraReconciliationBasis,
                  opening: data.periodOpeningNetPosition,
                  closing: data.periodClosingNetPosition,
                }}
              />
            )}
          </details>
        ) : (
          <ErpNetPositionSalesProfit companyId={selectedCompany.id} fromDate={fromDate} toDate={toDate} />
        )
      )}

      {isDeveloperMode && data && <ErpOperatingReconciliation data={data} formatAmount={formatAmount} />}

      {/* ── Assets + Liabilities side by side ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div role="group" aria-label="Net Position group controls" className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setBulkGroups({ companyId: selectedCompany?.id, open: true })}
          >
            Show All
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setBulkGroups({ companyId: selectedCompany?.id, open: false })}
          >
            Hide All
          </Button>
        </div>
        {accountOrder.canArrange && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {accountOrder.arranging ? "Drag grouped accounts or use the arrows. Saved for all users." : ""}
            </span>
            <Button
              size="sm"
              variant={accountOrder.arranging ? "default" : "outline"}
              onClick={() => accountOrder.setArranging(!accountOrder.arranging)}
              disabled={accountOrder.isSaving}
              data-testid="button-arrange-net-position"
            >
              {accountOrder.arranging ? "Finish arranging" : "Arrange groups & accounts"}
            </Button>
          </div>
        )}
      </div>
      {selectedCompany?.companyType === "erp" && roleReady ? (
        <ErpInventoryReconciliation
          key={`inventory-reconciliation-${selectedCompany.id}`}
          companyId={selectedCompany.id}
          day={toDate}
          assets={assetsPanel}
          liabilities={liabilitiesPanel}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {assetsPanel()}
          {liabilitiesPanel()}
        </div>
      )}

      {selectedCompany?.id != null && (
        <ErpCustomNetPositionView
          key={selectedCompany.id}
          companyId={selectedCompany.id}
          data={adjustedReport}
          formatAmount={formatAmount}
        />
      )}

      {fxHistorySide && data && (
        <FxHistoryDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setFxHistorySide(null);
          }}
          gain={isFiltered ? undefined : data.forUs.accounts.find((a) => a.code === "FX_UNREALIZED_GAIN")}
          loss={isFiltered ? undefined : data.onUs.accounts.find((a) => a.code === "FX_UNREALIZED_LOSS")}
          historical={isFiltered}
          asOf={toDate || undefined}
          scope="erp"
          companyId={selectedCompany?.id}
        />
      )}

      {/* ── Amounts not yet in the ledger (never in the totals) ── */}

      {/* ── Partner capital / equity (Supplier Partner only) ── */}
      {showPartnerEquity && (
        <SidePanel
          id="equity"
          title="Partner Capital / Equity"
          subtitle={`${data?.equity?.accounts?.length || 0} equity accounts — excluded from Net Position totals`}
          side="equity"
          total={data?.equity?.total ?? 0}
          accounts={data?.equity?.accounts || []}
          formatAmount={formatAmount}
        />
      )}

      {/* SP Partner: Realized POS Profit */}
      {((data?.spPosProfit ?? 0) !== 0 || hasSpPosProfitBaseline) && (
        <Card data-testid="card-sp-pos-profit" className="overflow-hidden">
          <div className="bg-blue-500/10 dark:bg-blue-500/15 px-5 py-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-base text-blue-600 dark:text-blue-400">
                    Realized Profit (POS Sales)
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Supplier partner POS profit —{" "}
                    {hasSpPosProfitBaseline
                      ? `monthly profit from ${data?.spPosProfitPeriodStartDate || data?.spPosProfitBaselineDate}`
                      : `monthly profit from ${data?.spPosProfitPeriodStartDate || "the first of this month"}`}
                  </div>
                </div>
              </div>
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${(data?.spPosProfit ?? 0) >= 0 ? "text-blue-600 dark:text-blue-400" : "text-destructive"}`}
              >
                {formatAmount(data?.spPosProfit ?? 0)}
              </span>
            </div>
          </div>
          <CardContent className="pt-3 pb-4">
            <div className="rounded-md overflow-hidden border border-border/60">
              <div className="flex items-center justify-between px-3 py-2.5 text-sm">
                <span className="text-foreground">Supplier Partner POS Profit</span>
                <span className="font-mono tabular-nums font-medium text-blue-600 dark:text-blue-400">
                  {formatAmount(data?.spPosProfit ?? 0)}
                </span>
              </div>
              <div className="px-3 py-2 bg-muted/40 text-xs text-muted-foreground border-t border-border/50">
                Formula: Sum of (sale price − cost price) for sales in this month
                {data?.spPosProfitPeriodStartDate
                  ? ` (${data.spPosProfitPeriodStartDate} to ${data.spPosProfitAsOfDate || "today"})`
                  : ""}
                . Prior months remain available through the date filter.
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
