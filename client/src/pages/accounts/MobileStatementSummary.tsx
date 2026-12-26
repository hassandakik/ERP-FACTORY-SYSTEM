// Extracted from ./AccountStatementView.tsx
import { ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { drCrClass } from "@/lib/formatNumber";
import { OpeningBalanceAmount, openingBalanceLabel } from "./AccountStatementOpeningBalance";
import { useAccountStatementViewState } from "./useAccountStatementViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

type AccountStatementViewModel = ReturnType<typeof useAccountStatementViewState>;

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
  AccountStatementViewModel,
  "showNativeBalance" | "openingBalance" | "formatAmount" | "displayClosingBalance" | "balSide"
> &
  AccountStatementViewModel["totals"]) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <ErpMobileSummaryGrid
      data-testid="account-statement-summary"
      items={[
        { label: t("accounts.transactions"), value: transactionCount },
        {
          label: openingBalanceLabel(showNativeBalance),
          value: (
            <OpeningBalanceAmount openingBalance={openingBalance} side={openingSide} formatAmount={formatAmount} />
          ),
        },
        {
          label: showNativeBalance ? t("accounts.historicalUsdClosing") : t("accounts.closingBalance"),
          value: (
            <>
              {formatAmount(Math.abs(displayClosingBalance))}
              <span className={`ms-1 text-[11px] font-normal opacity-70 ${drCrClass(balSide(displayClosingBalance))}`}>
                {balSide(displayClosingBalance)}
              </span>
            </>
          ),
        },
        {
          label: showNativeBalance ? t("accounts.historicUsdDebit") : t("accounts.totalDebit"),
          value: formatAmount(totalDebit),
        },
        {
          label: showNativeBalance ? t("accounts.historicUsdCredit") : t("accounts.totalCredit"),
          value: formatAmount(totalCredit),
        },
      ]}
    />
  );
}
