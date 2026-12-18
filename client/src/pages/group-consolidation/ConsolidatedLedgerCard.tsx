// Extracted from ./GroupConsolidationAccounting.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";

export function ConsolidatedLedgerCard({
  report,
}: {
  report: { data: NonNullable<ReturnType<typeof useGroupConsolidationAccountingState>["report"]["data"]> };
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Consolidated ledger — provisional USD</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(
            [
              ["Total assets", report.data.totals.assetsUsd],
              ["Total liabilities", report.data.totals.liabilitiesUsd],
              ["Total equity", report.data.totals.equityUsd],
              ["Period income", report.data.totals.periodIncomeUsd],
              ["Period cost of sales", report.data.totals.periodCostOfSalesUsd],
              ["Period operating expenses", report.data.totals.periodOperatingExpensesUsd],
              [
                "Period result (pre internal-sale elimination)",
                report.data.totals.periodResultBeforeInternalSalesEliminationUsd,
              ],
              ["Unmatched intercompany balances", report.data.totals.unmatchedIntercompanyUsd],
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
            <span className="text-muted-foreground">Original debits</span>
            <p className="font-medium tabular-nums">{report.data.totals.grossDebitUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Original credits</span>
            <p className="font-medium tabular-nums">{report.data.totals.grossCreditUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Presentation-only elimination</span>
            <p className="font-medium tabular-nums">{report.data.totals.eliminationDebitUsd} per side</p>
          </div>
          <div>
            <span className="text-muted-foreground">Adjusted debits</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedDebitUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Adjusted credits</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedCreditUsd}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Unbalanced difference</span>
            <p className="font-medium tabular-nums">{report.data.totals.adjustedUnbalancedUsd}</p>
          </div>
        </div>
        <p className="text-sm font-semibold">This is not a certified consolidated financial statement.</p>
        {report.data.certification.blockers.map((w, i) => (
          <p className="text-xs text-muted-foreground" key={i}>
            • {w}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}
