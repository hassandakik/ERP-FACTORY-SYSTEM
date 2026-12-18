// Statement and book balances grid of the cash/bank reconciliation page.
import { fmt } from "./CashBankReconciliationTypes";
import type { useCashBankReconciliationState } from "./useCashBankReconciliationState";

type ReconciliationDetail = NonNullable<ReturnType<typeof useCashBankReconciliationState>["detail"]["data"]>;

export function CashBankReconciliationBalanceGrid({ balances }: { balances: ReconciliationDetail["balances"] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {(
        [
          ["Statement opening", balances.statementOpening],
          ["Statement closing", balances.statementClosing],
          ["Ledger opening at period start", balances.bookOpening],
          ["Ledger closing at period end", balances.bookClosing],
          ["Outstanding book movements", balances.unclearedBook],
          ["Unmatched statement movements", balances.unmatchedStatement],
          ["Adjusted book balance", balances.adjustedBook],
          ["Unexplained residual", balances.residual],
        ] as Array<[string, string | null]>
      ).map(([label, value]) => (
        <div key={label}>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-semibold tabular-nums">{fmt(value)}</p>
        </div>
      ))}
    </div>
  );
}
