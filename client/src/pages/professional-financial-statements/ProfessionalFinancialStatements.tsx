/** Phase 11 — company financial statement presentation, export and drill-down. */
import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErpReportPrintFooter } from "@/erp-core";
import { PageHeader } from "@/components/PageHeader";
import { Figure, SectionTable, number, type Package } from "./ProfessionalFinancialStatementsExportedCsv";
import { FinancialStatementsPeriodCard } from "./FinancialStatementsPeriodCard";
import { useProfessionalFinancialStatementsQuery } from "./useProfessionalFinancialStatementsQuery";
import { FinancialStatementsCashFlowCard } from "./FinancialStatementsCashFlowCard";
import { FinancialStatementsControlsCard } from "./FinancialStatementsControlsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  professionalFinancialStatementsText,
  professionalFinancialStatementsCatalog,
} from "@/i18n/catalog/professional-financial-statements";
export default function ProfessionalFinancialStatements() {
  const { t, tNode } = useModuleTranslation(professionalFinancialStatementsCatalog);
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
        title={t("professional-financial-statements.professionalFinancialStatement")}
        meta={
          <>
            {tNode("professional-financial-statements.usdPostedHistoricalBase", {
              name: selectedCompany?.name ?? t("professional-financial-statements.selectedCompany"),
            })}
          </>
        }
        subtitle={t("professional-financial-statements.sourceAccountingVouchersAre")}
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
        <ErrorText role="alert" className="text-sm text-destructive">
          {(data.error as Error).message}
        </ErrorText>
      )}
      {data.isLoading && (
        <p className="text-sm text-muted-foreground">
          {t("professional-financial-statements.loadingFinancialStatements")}
        </p>
      )}
      {pkg && now && (
        <>
          <div className="space-y-2 border-b pb-3">
            <p className="text-base font-semibold">
              {selectedCompany?.name ??
                professionalFinancialStatementsText("professional-financial-statements.companyCompanyid", {
                  companyId: pkg.companyId,
                })}
            </p>
            <p className="text-sm">
              {tNode("professional-financial-statements.fromThroughUsd", {
                fromDate: pkg.fromDate,
                asOfDate: pkg.asOfDate,
              })}
            </p>
            {pkg.comparisonPeriod && (
              <p className="text-sm text-muted-foreground">
                {tNode("professional-financial-statements.comparison2", {
                  fromDate: pkg.comparisonPeriod.fromDate,
                  asOfDate: pkg.comparisonPeriod.asOfDate,
                })}
              </p>
            )}
            <p className="text-sm font-semibold text-destructive">
              {tNode("professional-financial-statements.provisionalNotCertifiedCurrent", { status })}
            </p>
          </div>
          <KeyFigures now={now} />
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
                      income: t("professional-financial-statements.incomeStatement"),
                      balance: t("professional-financial-statements.balanceSheet"),
                      equity: t("professional-financial-statements.changesInEquity"),
                      cash: t("professional-financial-statements.cashFlowWorkpaper"),
                      notes: t("professional-financial-statements.accountingDisclosures"),
                    } as const
                  )[value]
                }
              </Button>
            ))}
          </div>
          {tab === "income" && (
            <Card>
              <CardHeader>
                <CardTitle>{t("professional-financial-statements.incomeStatementProfitLoss")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <SectionTable
                  title={t("professional-financial-statements.revenue")}
                  current={now.profitAndLoss.revenue}
                  previous={prior?.profitAndLoss.revenue}
                />
                <SectionTable
                  title={t("professional-financial-statements.costOfSales")}
                  current={now.profitAndLoss.costOfSales}
                  previous={prior?.profitAndLoss.costOfSales}
                />
                <Figure
                  label={t("professional-financial-statements.grossProfit")}
                  current={now.profitAndLoss.grossProfitUsd}
                  previous={prior?.profitAndLoss.grossProfitUsd}
                />
                <SectionTable
                  title={t("professional-financial-statements.otherIncome")}
                  current={now.profitAndLoss.otherIncome}
                  previous={prior?.profitAndLoss.otherIncome}
                />
                <SectionTable
                  title={t("professional-financial-statements.otherOperatingExpenses")}
                  current={now.profitAndLoss.operatingExpenses}
                  previous={prior?.profitAndLoss.operatingExpenses}
                />
                <Figure
                  label={t("professional-financial-statements.operatingResult")}
                  current={now.profitAndLoss.operatingResultUsd}
                  previous={prior?.profitAndLoss.operatingResultUsd}
                />
                <Figure
                  label={t("professional-financial-statements.netResultProvisional")}
                  current={now.profitAndLoss.periodNetResultUsd}
                  previous={prior?.profitAndLoss.periodNetResultUsd}
                />
                <p className="text-xs text-muted-foreground">
                  {t("professional-financial-statements.periodPLExcludes")}
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "balance" && (
            <Card>
              <CardHeader>
                <CardTitle>{t("professional-financial-statements.statementOfFinancialPosition")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <SectionTable
                  title={t("professional-financial-statements.assets")}
                  current={now.financialPosition.assets}
                  previous={prior?.financialPosition.assets}
                />
                <SectionTable
                  title={t("professional-financial-statements.liabilities")}
                  current={now.financialPosition.liabilities}
                  previous={prior?.financialPosition.liabilities}
                />
                <SectionTable
                  title={t("professional-financial-statements.equityBeforeUnclosedEarnings")}
                  current={now.financialPosition.equity}
                  previous={prior?.financialPosition.equity}
                />
                <Figure
                  label={t("professional-financial-statements.unclosedEarningsCarriedIn")}
                  current={now.financialPosition.unclosedEarningsUsd}
                  previous={prior?.financialPosition.unclosedEarningsUsd}
                />
                <Figure
                  label={t("professional-financial-statements.totalEquityIncludingUnclosed")}
                  current={now.financialPosition.totalEquityIncludingEarningsUsd}
                  previous={prior?.financialPosition.totalEquityIncludingEarningsUsd}
                />
                <SectionTable
                  title={t("professional-financial-statements.unclassifiedAccountsNotForced")}
                  current={now.financialPosition.unclassified}
                  previous={prior?.financialPosition.unclassified}
                />
                <Figure
                  label={t("professional-financial-statements.assetsLiabilitiesEquityBefore")}
                  current={now.financialPosition.reportedBalanceSheetDifferenceUsd}
                  previous={prior?.financialPosition.reportedBalanceSheetDifferenceUsd}
                />
                <Figure
                  label={t("professional-financial-statements.residualAfterSeparatelyDisclos")}
                  current={now.financialPosition.assetsMinusLiabilitiesAndEquityUsd}
                  previous={prior?.financialPosition.assetsMinusLiabilitiesAndEquityUsd}
                />
                <p className="text-xs text-muted-foreground">
                  {t("professional-financial-statements.customerAndSupplierCredit")}
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "equity" && (
            <Card>
              <CardHeader>
                <CardTitle>{t("professional-financial-statements.statementOfChangesIn")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Figure
                  label={t("professional-financial-statements.totalEquityAtStart")}
                  current={now.changesInEquity.openingTotalEquityUsd}
                  previous={prior?.changesInEquity.openingTotalEquityUsd}
                />
                <Figure
                  label={t("professional-financial-statements.periodProfitLoss")}
                  current={now.changesInEquity.periodResultUsd}
                  previous={prior?.changesInEquity.periodResultUsd}
                />
                <Figure
                  label={t("professional-financial-statements.otherBookedEquityMovements")}
                  current={now.changesInEquity.otherBookedEquityMovementsUsd}
                  previous={prior?.changesInEquity.otherBookedEquityMovementsUsd}
                />
                <Figure
                  label={t("professional-financial-statements.totalEquityAtEnd")}
                  current={now.changesInEquity.closingTotalEquityUsd}
                  previous={prior?.changesInEquity.closingTotalEquityUsd}
                />
                <Figure
                  label={t("professional-financial-statements.equityMovementReconciliationDi")}
                  current={now.changesInEquity.differenceUsd}
                  previous={prior?.changesInEquity.differenceUsd}
                />
                <p className="text-sm text-muted-foreground">
                  {t("professional-financial-statements.otherBookedEquityMovements2")}
                </p>
              </CardContent>
            </Card>
          )}
          {tab === "cash" && <FinancialStatementsCashFlowCard now={now} prior={prior} />}
          {tab === "notes" && <FinancialStatementsControlsCard pkg={pkg} now={now} prior={prior} />}
        </>
      )}
      <ErpReportPrintFooter
        title={t("professional-financial-statements.provisionalFinancialStatements")}
        companyName={selectedCompany?.name}
        fromDate={pkg?.fromDate ?? start}
        toDate={pkg?.asOfDate ?? end}
      />
    </div>
  );
}

function KeyFigures({ now }: { now: Package["current"] }) {
  const { t } = useModuleTranslation(professionalFinancialStatementsCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(
        [
          [t("professional-financial-statements.periodRevenue"), now.profitAndLoss.revenue.totalUsd],
          [t("professional-financial-statements.grossProfit"), now.profitAndLoss.grossProfitUsd],
          [t("professional-financial-statements.netResult"), now.profitAndLoss.periodNetResultUsd],
          [t("professional-financial-statements.assets"), now.financialPosition.assets.totalUsd],
          [t("professional-financial-statements.liabilities"), now.financialPosition.liabilities.totalUsd],
          [
            t("professional-financial-statements.equityIncludingUnclosedEarning"),
            now.financialPosition.totalEquityIncludingEarningsUsd,
          ],
          [t("professional-financial-statements.actualCashMovement"), now.cashFlow.actualCashMovementUsd],
          [
            t("professional-financial-statements.reportedBalanceSheetDifference"),
            now.financialPosition.reportedBalanceSheetDifferenceUsd,
          ],
        ] as Array<[string, string]>
      ).map(([label, value]) => (
        <div key={label}>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-semibold text-lg tabular-nums">{number(value)}</p>
        </div>
      ))}
    </div>
  );
}
