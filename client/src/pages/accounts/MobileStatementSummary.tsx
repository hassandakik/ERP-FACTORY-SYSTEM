// Extracted from ./AccountStatementView.tsx
import { ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { drCrClass } from "@/lib/formatNumber";
import { OpeningBalanceAmount, openingBalanceLabel } from "./AccountStatementOpeningBalance";
import { useAccountStatementViewState } from "./useAccountStatementViewState";

export function MobileStatementSummary({
  transactionCount,
  showNativeBalance,
  openingBalance,
  openingSide,
  formatAmount,
  displayClosingBalance,
  balSide,
  totalDebit,
  totalCredit,
}: Pick<
  ReturnType<typeof useAccountStatementViewState>,
  | "transactionCount"
  | "showNativeBalance"
  | "openingBalance"
  | "openingSide"
  | "formatAmount"
  | "displayClosingBalance"
  | "balSide"
  | "totalDebit"
  | "totalCredit"
>) {
  return (
    <ErpMobileSummaryGrid
      data-testid="account-statement-summary"
      items={[
        { label: "Transactions", value: transactionCount },
        {
          label: openingBalanceLabel(showNativeBalance),
          value: (
            <OpeningBalanceAmount openingBalance={openingBalance} side={openingSide} formatAmount={formatAmount} />
          ),
        },
        {
          label: showNativeBalance ? "Historical USD closing" : "Closing Balance",
          value: (
            <>
              {formatAmount(Math.abs(displayClosingBalance))}
              <span className={`ms-1 text-[11px] font-normal opacity-70 ${drCrClass(balSide(displayClosingBalance))}`}>
                {balSide(displayClosingBalance)}
              </span>
            </>
          ),
        },
        { label: showNativeBalance ? "Historic USD debit" : "Total Debit", value: formatAmount(totalDebit) },
        { label: showNativeBalance ? "Historic USD credit" : "Total Credit", value: formatAmount(totalCredit) },
      ]}
    />
  );
}
