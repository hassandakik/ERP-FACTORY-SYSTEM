import { cashBankReconciliationText } from "@/i18n/catalog/cash-bank-reconciliation";
// Statement and book balances grid of the cash/bank reconciliation page.
import type { useCashBankReconciliationState } from "./useCashBankReconciliationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";

type ReconciliationDetail = NonNullable<ReturnType<typeof useCashBankReconciliationState>["detail"]["data"]>;

export function CashBankReconciliationBalanceGrid({ balances }: { balances: ReconciliationDetail["balances"] }) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {(
        [
          [t("cash-bank-reconciliation.statementOpening"), balances.statementOpening],
          [t("cash-bank-reconciliation.statementClosing"), balances.statementClosing],
          [t("cash-bank-reconciliation.ledgerOpeningAtPeriod"), balances.bookOpening],
          [t("cash-bank-reconciliation.ledgerClosingAtPeriod"), balances.bookClosing],
          [t("cash-bank-reconciliation.outstandingBookMovements"), balances.unclearedBook],
          [t("cash-bank-reconciliation.unmatchedStatementMovements"), balances.unmatchedStatement],
          [t("cash-bank-reconciliation.adjustedBookBalance"), balances.adjustedBook],
          [t("cash-bank-reconciliation.unexplainedResidual"), balances.residual],
        ] as Array<[string, string | null]>
      ).map(([label, value]) => (
        <div key={label}>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-semibold tabular-nums">
            {value ?? cashBankReconciliationText("cash-bank-reconciliation.unverified")}
          </p>
        </div>
      ))}
    </div>
  );
}
