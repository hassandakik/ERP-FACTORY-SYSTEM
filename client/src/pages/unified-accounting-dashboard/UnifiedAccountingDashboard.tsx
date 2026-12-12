import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UnifiedAccountingBudgetBridge } from "@/components/financial/UnifiedAccountingBudgetBridge";
import { PageHeader } from "@/components/PageHeader";
import { Breakdown, Value, money } from "./UnifiedAccountingDashboardTypes";
import {
  Details,
  UnifiedAccountingDashboardCardSection,
  useUnifiedAccountingDashboardState,
} from "./useUnifiedAccountingDashboardState";
import { UnifiedAccountingCostComparisonCard } from "./UnifiedAccountingCostComparisonCard";

export default function UnifiedAccountingDashboard() {
  const {
    asOfDate,
    csv,
    data,
    fromDate,
    go,
    nav,
    prefix,
    selectedCompany,
    setAsOfDate,
    setFromDate,
    setShowOperations,
    setTab,
    showOperations,
    tab,
    x,
  } = useUnifiedAccountingDashboardState();
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as typeof tab)}
      className="space-y-5 p-3 sm:p-5"
      data-testid="unified-accounting-dashboard"
    >
      <PageHeader
        title="Unified Net Position & Accounting Dashboard"
        meta={
          <>
            {selectedCompany?.name ?? "Selected company"} · One company · Posted historical USD accounting ·
            Provisional, not certified
          </>
        }
      />
      <UnifiedAccountingDashboardCardSection
        asOfDate={asOfDate}
        csv={csv}
        data={data}
        fromDate={fromDate}
        setAsOfDate={setAsOfDate}
        setFromDate={setFromDate}
        setShowOperations={setShowOperations}
        showOperations={showOperations}
        x={x}
      />
      {data.isLoading && <LoadingState title="Reading posted financial records" />}
      {data.isError && (
        <ErrorState
          title="Could not load accounting dashboard"
          description={data.error.message}
          actionLabel="Retry"
          onAction={() => void data.refetch()}
        />
      )}
      {data.data && !x && (
        <ErrorState
          title="Accounting figures unavailable"
          description="Dashboard company or accounting basis does not match the selected company. Figures have been withheld."
          actionLabel="Retry"
          onAction={() => void data.refetch()}
        />
      )}
      {!data.isError && x && (
        <>
          <div className="space-y-1">
            <p className="font-semibold text-sm">
              Period {x.fromDate} through {x.asOfDate} · USD
            </p>
            <p className="text-destructive text-sm">
              PROVISIONAL — NOT CERTIFIED.
              {x.controls.blockers.length > 0 ? " " + x.controls.blockers.length + " accounting blocker(s)." : ""}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Value label="Booked assets" value={x.financialPosition.assetsUsd} />
            <Value label="Booked liabilities" value={x.financialPosition.liabilitiesUsd} />
            <Value
              label="Booked net assets"
              value={x.financialPosition.netAssetsUsd}
              explain="Assets less liabilities, no unposted stock added"
            />
            <Value label="Equity incl. unclosed earnings" value={x.financialPosition.equityIncludingEarningsUsd} />
            <Value label="Period revenue" value={x.performance.salesRevenueUsd} />
            <Value label="Period gross profit" value={x.performance.grossProfitUsd} />
            <Value label="Period net profit" value={x.performance.netProfitUsd} />
            <Value label="Cash movement (posted)" value={x.performance.recognizedCashMovementUsd} />
          </div>
          <TabsList aria-label="Accounting dashboard">
            {(["position", "profit", "budgets", "stock", "controls"] as const).map((k) => (
              <TabsTrigger key={k} value={k}>
                {
                  (
                    {
                      position: "Booked net position",
                      profit: "Income & costs",
                      budgets: "Cost centers & budgets",
                      stock: "Stock & management bridge",
                      controls: "Controls & source detail",
                    } as const
                  )[k]
                }
              </TabsTrigger>
            ))}
          </TabsList>
          {tab === "position" && (
            <TabsContent value="position">
              <Card>
                <CardHeader>
                  <CardTitle>Posted accounting net position</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid sm:grid-cols-2 gap-6">
                    <Breakdown title="Booked asset composition" totals={x.financialPosition.assetClasses} />
                    <Breakdown title="Booked liability composition" totals={x.financialPosition.liabilityClasses} />
                  </div>
                  <div className="space-y-2 border-t pt-3">
                    <div className="flex justify-between text-sm gap-3">
                      <strong>Assets less liabilities</strong>
                      <strong className="tabular-nums">{money(x.financialPosition.netAssetsUsd)} USD</strong>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>Booked equity (incl. unclosed earnings)</span>
                      <span className="tabular-nums">{money(x.financialPosition.equityIncludingEarningsUsd)}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-3 text-destructive">
                      <span>Assets − liabilities − equity (before unclassified)</span>
                      <strong className="tabular-nums">
                        {money(x.financialPosition.reportedBalanceSheetDifferenceUsd)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>Unclassified posted accounts (signed net, not assigned to equity)</span>
                      <span className="tabular-nums">{money(x.financialPosition.unclassifiedUsd)}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>Residual after separately displaying unclassified accounts</span>
                      <strong className="tabular-nums">{money(x.financialPosition.unexplainedDifferenceUsd)}</strong>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Company standalone booked balances only. The accounting difference is displayed, not forced to zero.
                    This is not the operating Factory 'What We Have / What We Owe' presentation.
                  </p>
                  <Button variant="outline" onClick={() => nav("/accounting/statements")}>
                    Open financial statements
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {tab === "profit" && (
            <TabsContent value="profit">
              <Card>
                <CardHeader>
                  <CardTitle>Period recognized revenue and expenses</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <Value label="Sales revenue" value={x.performance.salesRevenueUsd} />
                    <Value label="Cost of sales" value={x.performance.costOfSalesUsd} />
                    <Value label="Gross profit" value={x.performance.grossProfitUsd} />
                    <Value label="Other income" value={x.performance.otherIncomeUsd} />
                    <Value label="Operating expenses" value={x.performance.operatingExpensesUsd} />
                    <Value label="Net booked result" value={x.performance.netProfitUsd} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    COGS is only the recognized posted cost of sales, not an estimated cost from an open Factory mix or
                    pending-loading invoice. Other income is separate from sales.
                  </p>
                  <Details title="Largest recorded revenue accounts" rows={x.drilldown.topRevenueAccounts} />
                  <Details title="Largest recorded COGS accounts" rows={x.drilldown.topCostAccounts} />
                  <Details title="Largest recorded expense accounts" rows={x.drilldown.topExpenses} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => nav("/accounting/statements")}>
                      Full profit & loss
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {tab === "budgets" && (
            <TabsContent value="budgets">
              <UnifiedAccountingBudgetBridge
                companyId={x.companyId}
                fromDate={x.fromDate}
                asOfDate={x.asOfDate}
                mode={prefix === "/factory" ? "factory" : prefix === "/properties" ? "properties" : "erp"}
                onOpenCostCenters={() => go(prefix === "/factory" ? "/factory/cost-centers" : "/cost-centers")}
              />
            </TabsContent>
          )}
          {tab === "stock" && (
            <TabsContent value="stock">
              <UnifiedAccountingCostComparisonCard
                showOperations={showOperations}
                setShowOperations={setShowOperations}
                x={x}
                go={go}
                prefix={prefix}
              />
            </TabsContent>
          )}
          {tab === "controls" && (
            <TabsContent value="controls">
              <Card>
                <CardHeader>
                  <CardTitle>Reconciliation and accounting controls</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <Value label="Trial balance difference" value={x.financialPosition.trialBalanceDifferenceUsd} />
                    <Value
                      label="Assets − liabilities − equity (before unclassified)"
                      value={x.financialPosition.reportedBalanceSheetDifferenceUsd}
                    />
                    <Value label="Remaining ledger residual" value={x.financialPosition.unexplainedDifferenceUsd} />
                    <Value
                      label="Cash-flow classification difference"
                      value={x.performance.cashFlowClassificationDifferenceUsd}
                    />
                    <div>
                      <p className="text-xs text-muted-foreground">Inventory posting cutover globally ready</p>
                      <p className="font-semibold">{x.controls.perpetualPostingGloballyReady ? "Yes" : "No"}</p>
                    </div>
                    <div className="col-span-2 sm:col-span-4 text-sm">
                      Historical FX compatibility check:{" "}
                      {x.historicalFx.legacyCompatibilityMode
                        ? "Legacy compatibility only — historical USD conversion is NOT verified"
                        : x.historicalFx.ready
                          ? "No tracked missing rows (not certified)"
                          : x.historicalFx.unresolvedEntryCount + " source line(s) missing historical USD base"}
                      .<p className="text-xs text-muted-foreground">{x.historicalFx.caveat}</p>
                    </div>
                  </div>
                  {x.controls.blockers.map((w, i) => (
                    <p key={i} className="text-sm text-destructive">
                      {w}
                    </p>
                  ))}
                  {x.controls.warnings.map((w, i) => (
                    <p key={i} className="text-sm">
                      {w}
                    </p>
                  ))}
                  <Details title="Largest recognized assets" rows={x.drilldown.topAssetAccounts} />
                  <Details title="Largest recognized liabilities" rows={x.drilldown.topLiabilities} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => nav("/accounting/fiscal-review")}>
                      Fiscal closing controls
                    </Button>
                    <Button variant="outline" onClick={() => nav("/accounting/history")}>
                      Historical accounting
                    </Button>
                    <Button variant="outline" onClick={() => nav("/accounting/statements")}>
                      Detailed statement
                    </Button>
                    <Button variant="outline" onClick={() => nav("/accounting/consolidation")}>
                      Intercompany workpaper
                    </Button>
                  </div>
                  <div className="space-y-2 border-t pt-3">
                    <h3 className="font-semibold">Accounting source disclosures</h3>
                    {x.disclosures.map((line, i) => (
                      <p key={i} className="text-xs text-muted-foreground">
                        {line}
                      </p>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </>
      )}
    </Tabs>
  );
}
