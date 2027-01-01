import { FileText, TrendingUp, TrendingDown, Scale } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { drCrClass } from "@/lib/balanceSide";
import { AccountStatementOpeningBalanceKpi } from "./AccountStatementOpeningBalance";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountStatementDesktopKpis({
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
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
      <StatCard filled compact title={t("accounts.transactions")} value={transactionCount} icon={FileText} />
      <AccountStatementOpeningBalanceKpi
        showNativeBalance={showNativeBalance}
        openingBalance={openingBalance}
        side={openingSide}
        formatAmount={formatAmount}
      />
      <StatCard
        filled
        compact
        tone="info"
        title={showNativeBalance ? t("accounts.historicalUsdDebit") : t("accounts.totalDebit")}
        value={formatAmount(totalDebit)}
        icon={TrendingUp}
      />
      <StatCard
        filled
        compact
        tone="success"
        title={showNativeBalance ? t("accounts.historicalUsdCredit") : t("accounts.totalCredit")}
        value={formatAmount(totalCredit)}
        icon={TrendingDown}
      />
      <StatCard
        filled
        compact
        title={showNativeBalance ? t("accounts.historicalUsdClosing") : t("accounts.closingBalance")}
        value={
          <span className={drCrClass(balSide(displayClosingBalance))}>
            {formatAmount(Math.abs(displayClosingBalance))}
            <span className="ms-1 text-xs font-normal opacity-70">{balSide(displayClosingBalance)}</span>
          </span>
        }
        icon={Scale}
      />
    </div>
  );
}
