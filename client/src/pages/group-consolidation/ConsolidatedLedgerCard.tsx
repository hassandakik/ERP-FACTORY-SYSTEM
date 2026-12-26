// Extracted from ./GroupConsolidationAccounting.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { groupConsolidationCatalog } from "@/i18n/catalog/group-consolidation";

export function ConsolidatedLedgerCard({
  report,
}: {
  report: { data: NonNullable<ReturnType<typeof useGroupConsolidationAccountingState>["report"]["data"]> };
}) {
  const { t, tNode } = useModuleTranslation(groupConsolidationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("group-consolidation.consolidatedLedgerProvisionalU")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(
            [
              [t("group-consolidation.totalAssets"), report.data.totals.assetsUsd],
              [t("group-consolidation.totalLiabilities"), report.data.totals.liabilitiesUsd],
              [t("group-consolidation.totalEquity"), report.data.totals.equityUsd],
              [t("group-consolidation.periodIncome"), report.data.totals.periodIncomeUsd],
              [t("group-consolidation.periodCostOfSales"), report.data.totals.periodCostOfSalesUsd],
              [t("group-consolidation.periodOperatingExpenses"), report.data.totals.periodOperatingExpensesUsd],
              [
                t("group-consolidation.periodResultPreInternal"),
                report.data.totals.periodResultBeforeInternalSalesEliminationUsd,
              ],
              [t("group-consolidation.unmatchedIntercompanyBalances"), report.data.totals.unmatchedIntercompanyUsd],
            ] as Array<[string, string]>
          ).map(([title, value]) => (
            <div key={title}>
              <p className="text-xs text-muted-foreground">{title}</p>
              <p className="font-semibold text-lg tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.originalDebits")}</span>
            <p className="font-medium tabular-nums">{report.data.totals.grossDebitUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.originalCredits")}</span>
            <p className="font-medium tabular-nums">{report.data.totals.grossCreditUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.presentationOnlyElimination")}</span>
            <p className="font-medium tabular-nums">
              {tNode("group-consolidation.perSide", { eliminationDebitUsd: report.data.totals.eliminationDebitUsd })}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.adjustedDebits")}</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedDebitUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.adjustedCredits")}</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedCreditUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">{t("group-consolidation.unbalancedDifference")}</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedUnbalancedUsd}</p>
          </div>
        </div>
        <p className="text-sm font-semibold">{t("group-consolidation.thisIsNotA")}</p>
        {report.data.certification.blockers.map((w, i) => (
          <p className="text-xs text-muted-foreground" key={i}>
            • {w}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}
