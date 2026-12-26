/** Phase 11 — company financial statement presentation, export and drill-down. */
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErpReportPrintFooter } from "@/erp-core";
import { PageHeader } from "@/components/PageHeader";
import { Figure, SectionTable, number } from "./ProfessionalFinancialStatementsExportedCsv";
import { FinancialStatementsPeriodCard } from "./FinancialStatementsPeriodCard";
import { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";
import { FinancialStatementsCashFlowCard } from "./FinancialStatementsCashFlowCard";
import { FinancialStatementsControlsCard } from "./FinancialStatementsControlsCard";
export default function ProfessionalFinancialStatements() {
  const professionalFinancialStatementsQuery = useProfessionalFinancialStatementsQuery();
  const { selectedCompany, start, setStart, end, setEnd, compare, setCompare, tab, setTab, data, pkg, now, prior } =
    professionalFinancialStatementsQuery;
  const status = useMemo(
    () => (now?.controls.blockers.length ?? 0) + (prior?.controls.blockers.length ?? 0),
    [now, prior]
  );
  return (
    <div className="space-y-5 p-3 sm:p-5 print:p-0" data-testid="professional-financial-statements">
      <PageHeader
        title="Professional Financial Statements"
        meta={
          <>
            {selectedCompany?.name ?? "Selected company"} · USD posted historical base · company standalone statements.
          </>
        }
        subtitle="Source accounting vouchers are never modified."
      />
      <FinancialStatementsPeriodCard
        start={start}
        setStart={setStart}
        end={end}
        setEnd={setEnd}
        data={data}
        pkg={pkg}
        compare={compare}
        setCompare={setCompare}
      />
      {data.isError && (
        <p role="alert" className="text-sm text-destructive">
          {(data.error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {data.isLoading && <p className="text-sm text-muted-foreground">Loading financial statements…</p>}
      {pkg && now && (
        <>
          <div className="space-y-2 border-b pb-3">
            <p className="text-base font-semibold">{selectedCompany?.name ?? "Company #" + pkg.companyId}</p>
            <p className="text-sm">
              From {pkg.fromDate} through {pkg.asOfDate} · USD
            </p>
            {pkg.comparisonPeriod && (
              <p className="text-sm text-muted-foreground">
                Comparison: {pkg.comparisonPeriod.fromDate} – {pkg.comparisonPeriod.asOfDate}
              </p>
            )}
            <p className="text-sm font-semibold text-destructive">
              PROVISIONAL — NOT CERTIFIED. {status} current/comparison financial control blocker(s).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["Period revenue", now.profitAndLoss.revenue.totalUsd],
                ["Gross profit", now.profitAndLoss.grossProfitUsd],
                ["Net result", now.profitAndLoss.periodNetResultUsd],
                ["Assets", now.financialPosition.assets.totalUsd],
                ["Liabilities", now.financialPosition.liabilities.totalUsd],
                ["Equity including unclosed earnings", now.financialPosition.totalEquityIncludingEarningsUsd],
                ["Actual cash movement", now.cashFlow.actualCashMovementUsd],
                ["Reported balance-sheet difference", now.financialPosition.reportedBalanceSheetDifferenceUsd],
              ] as Array<[string, string]>
            ).map(([label, value]) => (
              <div key={label}>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-semibold text-lg tabular-nums">{number(value)}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            {(["income", "balance", "equity", "cash", "notes"] as const).map((value) => (
              <Button
                size="sm"
                key={value}
                variant={tab === value ? "default" : "outline"}
                onClick={() => setTab(value)}
              >
                {
                  (
                    {
                      income: "Income statement",
                      balance: "Balance sheet",
                      equity: "Changes in equity",
                      cash: "Cash-flow workpaper",
                      notes: "Accounting disclosures",
                    } as const
                  )[value]
                }
              </Button>
            ))}
          </div>
          {tab === "income" && (
            <Card>
              <CardHeader>
                <CardTitle>Income statement — profit & loss</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <SectionTable
                  title="Revenue"
                  current={now.profitAndLoss.revenue}
                  previous={prior?.profitAndLoss.revenue}
                />
                <SectionTable
                  title="Cost of sales"
                  current={now.profitAndLoss.costOfSales}
                  previous={prior?.profitAndLoss.costOfSales}
                />
                <Figure
                  label="Gross profit"
                  current={now.profitAndLoss.grossProfitUsd}
                  previous={prior?.profitAndLoss.grossProfitUsd}
                />
                <SectionTable
                  title="Other income"
                  current={now.profitAndLoss.otherIncome}
                  previous={prior?.profitAndLoss.otherIncome}
                />
                <SectionTable
                  title="Other operating expenses"
                  current={now.profitAndLoss.operatingExpenses}
                  previous={prior?.profitAndLoss.operatingExpenses}
                />
                <Figure
                  label="Operating result"
                  current={now.profitAndLoss.operatingResultUsd}
                  previous={prior?.profitAndLoss.operatingResultUsd}
                />
                <Figure
                  label="NET RESULT — PROVISIONAL"
                  current={now.profitAndLoss.periodNetResultUsd}
                  previous={prior?.profitAndLoss.periodNetResultUsd}
                />
                <p className="text-xs text-muted-foreground">
                  Period P&L excludes fiscal closing journals, includes only posted ledger lines, and does not invent
                  inventory costs from operational sales prices.
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "balance" && (
            <Card>
              <CardHeader>
                <CardTitle>Statement of financial position — balance sheet</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <SectionTable
                  title="Assets"
                  current={now.financialPosition.assets}
                  previous={prior?.financialPosition.assets}
                />
                <SectionTable
                  title="Liabilities"
                  current={now.financialPosition.liabilities}
                  previous={prior?.financialPosition.liabilities}
                />
                <SectionTable
                  title="Equity before unclosed earnings"
                  current={now.financialPosition.equity}
                  previous={prior?.financialPosition.equity}
                />
                <Figure
                  label="Unclosed earnings carried in GL accounts"
                  current={now.financialPosition.unclosedEarningsUsd}
                  previous={prior?.financialPosition.unclosedEarningsUsd}
                />
                <Figure
                  label="Total equity including unclosed earnings"
                  current={now.financialPosition.totalEquityIncludingEarningsUsd}
                  previous={prior?.financialPosition.totalEquityIncludingEarningsUsd}
                />
                <SectionTable
                  title="Unclassified accounts (not forced into totals)"
                  current={now.financialPosition.unclassified}
                  previous={prior?.financialPosition.unclassified}
                />
                <Figure
                  label="Assets − liabilities − equity (before unclassified)"
                  current={now.financialPosition.reportedBalanceSheetDifferenceUsd}
                  previous={prior?.financialPosition.reportedBalanceSheetDifferenceUsd}
                />
                <Figure
                  label="Residual after separately disclosed unclassified accounts"
                  current={now.financialPosition.assetsMinusLiabilitiesAndEquityUsd}
                  previous={prior?.financialPosition.assetsMinusLiabilitiesAndEquityUsd}
                />
                <p className="text-xs text-muted-foreground">
                  Customer and supplier credit/debit balances appear on their actual side. Unknown accounts remain
                  visible. A difference is not plugged.
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "equity" && (
            <Card>
              <CardHeader>
                <CardTitle>Statement of changes in equity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Figure
                  label="Total equity at start of period"
                  current={now.changesInEquity.openingTotalEquityUsd}
                  previous={prior?.changesInEquity.openingTotalEquityUsd}
                />
                <Figure
                  label="Period profit / loss"
                  current={now.changesInEquity.periodResultUsd}
                  previous={prior?.changesInEquity.periodResultUsd}
                />
                <Figure
                  label="Other booked equity movements — allocation unverified"
                  current={now.changesInEquity.otherBookedEquityMovementsUsd}
                  previous={prior?.changesInEquity.otherBookedEquityMovementsUsd}
                />
                <Figure
                  label="TOTAL EQUITY AT END OF PERIOD"
                  current={now.changesInEquity.closingTotalEquityUsd}
                  previous={prior?.changesInEquity.closingTotalEquityUsd}
                />
                <Figure
                  label="Equity movement reconciliation difference"
                  current={now.changesInEquity.differenceUsd}
                  previous={prior?.changesInEquity.differenceUsd}
                />
                <p className="text-sm text-muted-foreground">
                  Other booked equity movements may include capital contributions, withdrawals, retained earnings
                  transfers or source reclassifications. They cannot be certified as shareholder transactions without
                  original voucher review.
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "cash" && <FinancialStatementsCashFlowCard now={now} prior={prior} />}
          {tab === "notes" && <FinancialStatementsControlsCard pkg={pkg} now={now} prior={prior} />}
        </>
      )}
      <ErpReportPrintFooter
        title="Provisional Financial Statements — Not Certified"
        companyName={selectedCompany?.name}
        fromDate={pkg?.fromDate ?? start}
        toDate={pkg?.asOfDate ?? end}
      />
    </div>
  );
}
