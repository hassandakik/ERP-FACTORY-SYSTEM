import { FileText, Layers, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { accountsCatalog } from "@/i18n/catalog/accounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatCount } from "@/lib/format";
import type { useAccountsState } from "./useAccountsState";

type AccountsState = ReturnType<typeof useAccountsState>;

/** The coloured counts above the account list; an open statement hides them. */
export function AccountFigures({
  model,
  counts,
  visible,
  activeAccountTab,
  selectedAccount,
}: Pick<AccountsState, "model" | "activeAccountTab" | "selectedAccount"> & {
  counts: AccountsState["accountCounts"];
  visible: boolean;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  if (!visible || activeAccountTab !== "view" || selectedAccount) return null;
  // Until the accounts have loaded a dash stands in for each count.
  const ready = !model.accountsLoading && !model.accountsError && Boolean(model.selectedCompany);
  const shown = ready ? counts : undefined;
  const figure = (testId: string, count: number | undefined) => (
    <span data-testid={testId}>{count === undefined ? "—" : formatCount(count)}</span>
  );
  return (
    <section
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      aria-label={t("accounts.accountsOverviewFigures")}
      data-testid="accounts-summary"
    >
      <StatCard
        filled
        title={t("accounts.totalAccounts")}
        value={figure("accounts-total-count", shown?.totalAccounts)}
        icon={Layers}
        tone="primary"
      />
      {!model.hideBalances && (
        <>
          <StatCard
            filled
            title={t("accounts.accountsBalance")}
            value={figure("accounts-with-balance-count", shown?.accountsWithBalance)}
            icon={Wallet}
            tone="info"
          />
          <StatCard
            filled
            title={t("accounts.debitBalances")}
            value={figure("accounts-debit-count", shown?.debitAccounts)}
            icon={TrendingUp}
            tone="success"
          />
          <StatCard
            filled
            title={t("accounts.creditBalances")}
            value={figure("accounts-credit-count", shown && shown.accountsWithBalance - shown.debitAccounts)}
            icon={FileText}
            tone="warning"
          />
        </>
      )}
    </section>
  );
}
