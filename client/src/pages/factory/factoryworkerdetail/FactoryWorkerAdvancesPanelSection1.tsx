// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUsd } from "@/lib/moneyDisplay";

export function FactoryWorkerAdvancesPanelSection1({
  salaryDeductionBal,
  loanBal,
  totalOwed,
}: {
  salaryDeductionBal: number;
  loanBal: number;
  totalOwed: number;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-1 pt-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground">Salary Advance Remaining</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3">
          <p
            className={`text-xl font-bold font-mono ${salaryDeductionBal > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}
            data-testid="kpi-salary-advance-balance"
          >
            {formatUsd(salaryDeductionBal, 2)}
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
            {formatUsd(loanBal, 2)}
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
            className={`text-xl font-bold font-mono ${totalOwed > 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}
            data-testid="kpi-total-advance-balance"
          >
            {formatUsd(totalOwed, 2)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {totalOwed > 0 ? "Worker owes company" : "All settled"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
