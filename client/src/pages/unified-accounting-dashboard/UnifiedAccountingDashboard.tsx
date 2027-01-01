import { isHiddenPage } from "@shared/hiddenPages";
import { renderAccountingControls } from "./AccountingControlsTab";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UnifiedAccountingBudgetBridge } from "@/components/financial/UnifiedAccountingBudgetBridge";
import { PageHeader } from "@/components/PageHeader";
import { Breakdown, type Dashboard, Value, money } from "./UnifiedAccountingDashboardTypes";
import {
  Details,
  UnifiedAccountingDashboardCardSection,
  useUnifiedAccountingDashboardState,
} from "./useUnifiedAccountingDashboardState";
import { UnifiedAccountingCostComparisonCard } from "./UnifiedAccountingCostComparisonCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  unifiedAccountingDashboardText,
  unifiedAccountingDashboardCatalog,
} from "@/i18n/catalog/unified-accounting-dashboard";

export default function UnifiedAccountingDashboard() {
  const { t, tNode } = useModuleTranslation(unifiedAccountingDashboardCatalog);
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
        title={t("unified-accounting-dashboard.unifiedNetPositionAccounting")}
        meta={
          <>
            {tNode("unified-accounting-dashboard.oneCompanyPostedHistorical", {
              name: selectedCompany?.name ?? t("unified-accounting-dashboard.selectedCompany"),
            })}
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
      {data.isLoading && <LoadingState title={t("unified-accounting-dashboard.readingPostedFinancialRecords")} />}
      {data.isError && (
        <ErrorState
          title={t("unified-accounting-dashboard.couldNotLoadAccounting")}
          description={data.error.message}
          actionLabel={t("unified-accounting-dashboard.retry")}
          onAction={() => void data.refetch()}
        />
      )}
      {data.data && !x && (
        <ErrorState
          title={t("unified-accounting-dashboard.accountingFiguresUnavailable")}
          description={t("unified-accounting-dashboard.dashboardCompanyOrAccounting")}
          actionLabel={t("unified-accounting-dashboard.retry")}
          onAction={() => void data.refetch()}
        />
      )}
      {!data.isError && x && (
        <>
          <div className="space-y-1">
            <p className="font-semibold text-sm">
              {tNode("unified-accounting-dashboard.periodThroughUsd", { fromDate: x.fromDate, asOfDate: x.asOfDate })}
            </p>
            <p className="text-destructive text-sm">
              {tNode("unified-accounting-dashboard.provisionalNotCertified", {
                value:
                  x.controls.blockers.length > 0
                    ? unifiedAccountingDashboardText("unified-accounting-dashboard.countAccountingBlockerS", {
                        count: x.controls.blockers.length,
                      })
                    : "",
              })}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Value label={t("unified-accounting-dashboard.bookedAssets")} value={x.financialPosition.assetsUsd} />
            <Value
              label={t("unified-accounting-dashboard.bookedLiabilities")}
              value={x.financialPosition.liabilitiesUsd}
            />
            <Value
              label={t("unified-accounting-dashboard.bookedNetAssets")}
              value={x.financialPosition.netAssetsUsd}
              explain={t("unified-accounting-dashboard.assetsLessLiabilitiesNo")}
            />
            <Value
              label={t("unified-accounting-dashboard.equityInclUnclosedEarnings")}
              value={x.financialPosition.equityIncludingEarningsUsd}
            />
            <Value label={t("unified-accounting-dashboard.periodRevenue")} value={x.performance.salesRevenueUsd} />
            <Value label={t("unified-accounting-dashboard.periodGrossProfit")} value={x.performance.grossProfitUsd} />
            <Value label={t("unified-accounting-dashboard.periodNetProfit")} value={x.performance.netProfitUsd} />
            <Value
              label={t("unified-accounting-dashboard.cashMovementPosted")}
              value={x.performance.recognizedCashMovementUsd}
            />
          </div>
          <TabsList aria-label={t("unified-accounting-dashboard.accountingDashboard")}>
            {(["position", "profit", "budgets", "stock", "controls"] as const).map((k) => (
              <TabsTrigger key={k} value={k}>
                {
                  (
                    {
                      position: t("unified-accounting-dashboard.bookedNetPosition"),
                      profit: t("unified-accounting-dashboard.incomeCosts"),
                      budgets: t("unified-accounting-dashboard.costCentersBudgets"),
                      stock: t("unified-accounting-dashboard.stockManagementBridge"),
                      controls: t("unified-accounting-dashboard.controlsSourceDetail"),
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
                  <CardTitle>{t("unified-accounting-dashboard.postedAccountingNetPosition")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid sm:grid-cols-2 gap-6">
                    <Breakdown
                      title={t("unified-accounting-dashboard.bookedAssetComposition")}
                      totals={x.financialPosition.assetClasses}
                    />
                    <Breakdown
                      title={t("unified-accounting-dashboard.bookedLiabilityComposition")}
                      totals={x.financialPosition.liabilityClasses}
                    />
                  </div>
                  <div className="space-y-2 border-t pt-3">
                    <div className="flex justify-between text-sm gap-3">
                      <strong>{t("unified-accounting-dashboard.assetsLessLiabilities")}</strong>
                      <strong className="tabular-nums">{money(x.financialPosition.netAssetsUsd)} USD</strong>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>{t("unified-accounting-dashboard.bookedEquityInclUnclosed")}</span>
                      <span className="tabular-nums">{money(x.financialPosition.equityIncludingEarningsUsd)}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-3 text-destructive">
                      <span>{t("unified-accounting-dashboard.assetsLiabilitiesEquityBefore")}</span>
                      <strong className="tabular-nums">
                        {money(x.financialPosition.reportedBalanceSheetDifferenceUsd)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>{t("unified-accounting-dashboard.unclassifiedPostedAccountsSign")}</span>
                      <span className="tabular-nums">{money(x.financialPosition.unclassifiedUsd)}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-3">
                      <span>{t("unified-accounting-dashboard.residualAfterSeparatelyDisplay")}</span>
                      <strong className="tabular-nums">{money(x.financialPosition.unexplainedDifferenceUsd)}</strong>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("unified-accounting-dashboard.companyStandaloneBookedBalance")}
                  </p>
                  <Button variant="outline" onClick={() => nav("/accounting/statements")}>
                    {t("unified-accounting-dashboard.openFinancialStatements")}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {tab === "profit" && <ProfitTab x={x} nav={nav} />}
          {tab === "budgets" && (
            <TabsContent value="budgets">
              <UnifiedAccountingBudgetBridge
                companyId={x.companyId}
                fromDate={x.fromDate}
                asOfDate={x.asOfDate}
                mode={prefix === "/factory" ? "factory" : prefix === "/properties" ? "properties" : "erp"}
                onOpenCostCenters={
                  isHiddenPage("/cost-centers")
                    ? undefined
                    : () => go(prefix === "/factory" ? "/factory/cost-centers" : "/cost-centers")
                }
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
          {renderAccountingControls({ tab, x, nav })}
        </>
      )}
    </Tabs>
  );
}

function ProfitTab({ x, nav }: { x: Dashboard; nav: (url: string) => void }) {
  const { t } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  return (
    <TabsContent value="profit">
      <Card>
        <CardHeader>
          <CardTitle>{t("unified-accounting-dashboard.periodRecognizedRevenueAnd")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <Value label={t("unified-accounting-dashboard.salesRevenue")} value={x.performance.salesRevenueUsd} />
            <Value label={t("unified-accounting-dashboard.costOfSales")} value={x.performance.costOfSalesUsd} />
            <Value label={t("unified-accounting-dashboard.grossProfit")} value={x.performance.grossProfitUsd} />
            <Value label={t("unified-accounting-dashboard.otherIncome")} value={x.performance.otherIncomeUsd} />
            <Value
              label={t("unified-accounting-dashboard.operatingExpenses")}
              value={x.performance.operatingExpensesUsd}
            />
            <Value label={t("unified-accounting-dashboard.netBookedResult")} value={x.performance.netProfitUsd} />
          </div>
          <p className="text-sm text-muted-foreground">{t("unified-accounting-dashboard.cogsIsOnlyThe")}</p>
          <Details
            title={t("unified-accounting-dashboard.largestRecordedRevenueAccounts")}
            rows={x.drilldown.topRevenueAccounts}
          />
          <Details
            title={t("unified-accounting-dashboard.largestRecordedCogsAccounts")}
            rows={x.drilldown.topCostAccounts}
          />
          <Details
            title={t("unified-accounting-dashboard.largestRecordedExpenseAccounts")}
            rows={x.drilldown.topExpenses}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => nav("/accounting/statements")}>
              {t("unified-accounting-dashboard.fullProfitLoss")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </TabsContent>
  );
}
