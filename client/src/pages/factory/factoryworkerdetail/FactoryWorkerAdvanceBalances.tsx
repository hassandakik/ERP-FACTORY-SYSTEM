// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

export function FactoryWorkerAdvanceBalances({
  salaryDeductionBal,
  loanBal,
  totalOwed,
}: {
  salaryDeductionBal: number;
  loanBal: number;
  totalOwed: number;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-1 pt-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground">Salary Advance Remaining</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3">
          <p
            className={`text-xl font-bold font-mono ${salaryDeductionBal > 0 ? "text-warning-soft-foreground" : "text-muted-foreground"}`}
            data-testid="kpi-salary-advance-balance"
          >
            {formatDisplayUsd(salaryDeductionBal, 2)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {salaryDeductionBal > 0 ? "Worker owes company" : "No outstanding"}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1 pt-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground">Loan Remaining</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3">
          <p
            className={`text-xl font-bold font-mono ${loanBal > 0 ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground"}`}
            data-testid="kpi-loan-balance"
          >
            {formatDisplayUsd(loanBal, 2)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {loanBal > 0 ? "Worker owes company" : "No outstanding"}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1 pt-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground">Total Balance</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3">
          <p
            className={`text-xl font-bold font-mono ${totalOwed > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
            data-testid="kpi-total-advance-balance"
          >
            {formatDisplayUsd(totalOwed, 2)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {totalOwed > 0 ? "Worker owes company" : "All settled"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
