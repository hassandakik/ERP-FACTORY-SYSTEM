// Extracted from ./AccountStatementView.tsx
import { FileText, TrendingUp, TrendingDown, Scale } from "lucide-react";
import { drCrClass } from "@/lib/formatNumber";
import { AccountStatementOpeningBalanceKpi } from "./AccountStatementOpeningBalance";

export function AccountStatementViewSection3({
  transactionCount,
  showNativeBalance,
  openingBalance,
  openingSide,
  formatAmount,
  totalDebit,
  totalCredit,
  balSide,
  displayClosingBalance,
}: {
  transactionCount: number;
  showNativeBalance: boolean;
  openingBalance: number;
  openingSide: string;
  formatAmount: (amt: number) => string;
  totalDebit: number;
  totalCredit: number;
  balSide: (val: number) => "Cr" | "Dr";
  displayClosingBalance: number;
}) {
  return (
    <div className="account-ledger-metrics">
      <div className="account-ledger-stat">
        <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-[11px] text-muted-foreground leading-none mb-0.5">Transactions</p>
          <p className="text-base font-semibold leading-none tabular-nums">{transactionCount}</p>
        </div>
      </div>
      <AccountStatementOpeningBalanceKpi
        showNativeBalance={showNativeBalance}
        openingBalance={openingBalance}
        side={openingSide}
        formatAmount={formatAmount}
      />
      <div className="account-ledger-stat">
        <TrendingUp className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-[11px] text-muted-foreground leading-none mb-0.5">
            {showNativeBalance ? "Historical USD debit" : "Total Debit"}
          </p>
          <p className="text-base font-semibold leading-none tabular-nums">{formatAmount(totalDebit)}</p>
        </div>
      </div>
      <div className="account-ledger-stat">
        <TrendingDown className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-[11px] text-muted-foreground leading-none mb-0.5">
            {showNativeBalance ? "Historical USD credit" : "Total Credit"}
          </p>
          <p className="text-base font-semibold leading-none tabular-nums">{formatAmount(totalCredit)}</p>
        </div>
      </div>
      <div className="account-ledger-stat">
        <Scale className="w-4 h-4 text-muted-foreground shrink-0" />
        <div>
          <p className="text-[11px] text-muted-foreground leading-none mb-0.5">
            {showNativeBalance ? "Historical USD closing" : "Closing Balance"}
          </p>
          <p
            className={`text-base font-semibold leading-none tabular-nums ${drCrClass(balSide(displayClosingBalance))}`}
          >
            <>
              {formatAmount(Math.abs(displayClosingBalance))}
              <span className={`ml-1 text-[11px] font-normal opacity-70 ${drCrClass(balSide(displayClosingBalance))}`}>
                {balSide(displayClosingBalance)}
              </span>
            </>
          </p>
        </div>
      </div>
    </div>
  );
}
