import { ErrorText } from "@/components/error-help/ErrorText";
import { formatFixed } from "@/lib/format";
import { type CostCenter } from "@/api/costCentersApi";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { RefreshCw, BarChart3 } from "lucide-react";
import { message, useCostCenterReportsState } from "./useCostCenterReportsState";
import {
  CostCenterReportsToolbar,
  CostCenterReportsControls,
  CostCenterReportsFilters,
} from "./CostCenterReportsControls";
import { CostCenterReportsTables } from "./CostCenterReportsTables";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

export function CostCenterReports(props: { baseUrl: string; centers: CostCenter[] }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  const {
    accountFilter,
    accounts,
    activity,
    activityError,
    activityLoading,
    budgetAmount,
    budgetCenter,
    budgetEntry,
    budgetList,
    budgetMonth,
    budgetNotes,
    budgetReason,
    budgetSave,
    centerFilter,
    centers,
    changeFilter,
    chart,
    consolidated,
    download,
    error,
    exporting,
    from,
    isEditor,
    isError,
    isLoading,
    navigateTo,
    offset,
    queryActive,
    refetch,
    setAccountFilter,
    setBudgetAmount,
    setBudgetCenter,
    setBudgetMonth,
    setBudgetNotes,
    setBudgetReason,
    setCenterFilter,
    setConsolidated,
    setFrom,
    setOffset,
    setTo,
    setTreatment,
    setView,
    summary,
    to,
    treatment,
    view,
  } = useCostCenterReportsState(props);
  const renderCostTrendChart = (totals: NonNullable<typeof summary>["totals"]) => (
    <LineChart data={chart} margin={{ top: 10, right: 18, left: 4, bottom: 4 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="month" fontSize={11} />
      <YAxis fontSize={11} width={65} />
      <Tooltip formatter={(v) => formatFixed(String(v))} />
      <Legend />
      <Line
        type="monotone"
        dataKey="Expense"
        name={t("financial.expenseSeries")}
        stroke="#2463af"
        dot={false}
        strokeWidth={2}
      />
      <Line
        type="monotone"
        dataKey="Budget"
        name={t("financial.budget")}
        stroke="#c68624"
        dot={false}
        strokeWidth={2}
      />
      {totals.unallocatedApplicable && (
        <Line
          type="monotone"
          dataKey="Unallocated"
          name={t("financial.unallocated2")}
          stroke="#b74c55"
          dot={false}
          strokeWidth={1}
        />
      )}
      {treatment !== "EXPENSE" && (
        <Line
          type="monotone"
          dataKey="Inventory (separate)"
          name={t("financial.inventorySeparate")}
          stroke="#72768a"
          dot={false}
          strokeWidth={1}
        />
      )}
    </LineChart>
  );
  return (
    <Card data-testid="cost-center-reports" className="overflow-hidden">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> {t("financial.reportsBudgets")}
          </CardTitle>
          <Button size="sm" variant="ghost" title={t("financial.refreshCostCenter")} onClick={() => void refetch()}>
            <RefreshCw className="w-4 h-4 me-1" /> {t("financial.refresh")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("financial.amountsUsePosted")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <CostCenterReportsFilters
          accountFilter={accountFilter}
          accounts={accounts}
          centerFilter={centerFilter}
          centers={centers}
          changeFilter={changeFilter}
          consolidated={consolidated}
          from={from}
          isEditor={isEditor}
          setAccountFilter={setAccountFilter}
          setCenterFilter={setCenterFilter}
          setConsolidated={setConsolidated}
          setFrom={setFrom}
          setOffset={setOffset}
          setTo={setTo}
          setTreatment={setTreatment}
          to={to}
          treatment={treatment}
        />
        {!queryActive && <p className="text-sm text-destructive">{t("financial.selectValidDateRange")}</p>}
        {isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {tNode("financial.cannotLoadReport", { message: message(error) })}
          </ErrorText>
        )}
        {isLoading && <p className="text-sm text-muted-foreground">{t("financial.loadingAnalytical")}</p>}
        {summary && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
              {(
                [
                  [t("financial.allocatedExpenseUsd"), summary.totals.expense],
                  [
                    t("financial.unallocatedExpenseUsd"),
                    summary.totals.unallocatedApplicable ? summary.totals.unallocated : "—",
                  ],
                  [t("financial.recognizedExpenseInScope"), summary.totals.recognizedExpense],
                  [t("financial.budgetUsd2"), summary.totals.budget],
                  [t("financial.varianceOverUnder"), summary.totals.variance],
                  [t("financial.inventoryCostSeparate"), summary.totals.inventoryCost],
                ] as Array<[string, string]>
              ).map(([label, value]) => (
                <div key={label} className="rounded-md border p-3 min-w-0">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="font-semibold font-mono break-all">{value === "—" ? "—" : formatFixed(value)}</p>
                </div>
              ))}
            </div>
            {accountFilter !== "all" && (
              <p className="text-xs text-muted-foreground">{t("financial.accountFiltersDoNot")}</p>
            )}
            {centerFilter !== "all" && (
              <p className="text-xs text-muted-foreground">{t("financial.unallocatedSource")}</p>
            )}
            {consolidated && (
              <p className="text-xs text-muted-foreground">
                {tNode("financial.consolidated", { count: summary.companyIds.length })}
              </p>
            )}
            {chart.length > 0 && (
              <div className="rounded-md border p-2">
                <p className="text-sm font-medium px-2">{t("financial.monthlyExpenseVs")}</p>
                <div className="h-64 w-full" role="img" aria-label={t("financial.costCenterExpense")}>
                  <ResponsiveContainer width="100%" height="100%">
                    {renderCostTrendChart(summary.totals)}
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            <CostCenterReportsToolbar
              download={download}
              exporting={exporting}
              setOffset={setOffset}
              setView={setView}
              view={view}
            />
            <CostCenterReportsTables
              view={view}
              summary={summary}
              consolidated={consolidated}
              activity={activity}
              activityError={activityError}
              activityLoading={activityLoading}
              navigateTo={navigateTo}
            />
            {view === "activity" && (
              <div className="flex gap-2 justify-between">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0 || activityLoading}
                  onClick={() => setOffset((v) => Math.max(0, v - 50))}
                >
                  {t("financial.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={activityLoading || (activity?.activity.length || 0) < 50}
                  onClick={() => setOffset((v) => v + 50)}
                >
                  {t("financial.next")}
                </Button>
              </div>
            )}
          </div>
        )}
        {!consolidated && isEditor && (
          <CostCenterReportsControls
            budgetAmount={budgetAmount}
            budgetCenter={budgetCenter}
            budgetEntry={budgetEntry}
            budgetList={budgetList}
            budgetMonth={budgetMonth}
            budgetNotes={budgetNotes}
            budgetReason={budgetReason}
            budgetSave={budgetSave}
            centers={centers}
            setBudgetAmount={setBudgetAmount}
            setBudgetCenter={setBudgetCenter}
            setBudgetMonth={setBudgetMonth}
            setBudgetNotes={setBudgetNotes}
            setBudgetReason={setBudgetReason}
          />
        )}
      </CardContent>
    </Card>
  );
}
