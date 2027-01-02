import { FileText, Layers, TrendingDown, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { analyticsCatalog } from "@/i18n/catalog/analytics";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { calculateNetAccountTotal, formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { selectExpensePeriodReport } from "../useAnalyticsLegacyWithExpenseParents";

/** Cash and bank accounts, each once: an account can be listed both as cash and as a bank. */
function cashAndBankAccounts({ accounts, bankTypeLedgerAccounts, cashAccounts }: AnalyticsLegacyState) {
  const banks = accounts.filter((account) => account.type === "bank");
  return [...new Set([...cashAccounts, ...bankTypeLedgerAccounts, ...banks])];
}

/** The page's four main figures; each opens its section. */
export function AnalyticsFigures({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { accountsFailed, accountsLoading, loadingPeriodExpenses, periodExpenses, setActiveSection } = analytics;
  const figure = (total: number) => (accountsFailed ? "—" : formatSignedSmartCurrency(total));
  const expenses = periodExpenses && selectExpensePeriodReport(periodExpenses, "expenses").total;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="analytics-figures">
      <StatCard
        filled
        icon={Layers}
        title={t("analytics.assets")}
        value={figure(calculateNetAccountTotal(analytics.assetAccounts))}
        loading={accountsLoading}
        onClick={() => setActiveSection("assets")}
      />
      <StatCard
        filled
        tone="warning"
        icon={FileText}
        title={t("analytics.liabilities")}
        value={figure(-calculateNetAccountTotal(analytics.liabilityAccounts) || 0)}
        loading={accountsLoading}
        onClick={() => setActiveSection("liabilities")}
      />
      <StatCard
        filled
        tone="success"
        icon={Wallet}
        title={t("analytics.cashAndBanks")}
        value={figure(calculateNetAccountTotal(cashAndBankAccounts(analytics)))}
        loading={accountsLoading}
        onClick={() => setActiveSection("cash")}
      />
      <StatCard
        filled
        tone="destructive"
        icon={TrendingDown}
        title={t("analytics.expenses")}
        value={expenses === undefined ? "—" : formatSignedSmartCurrency(expenses)}
        loading={loadingPeriodExpenses}
        onClick={() => setActiveSection("expenses")}
      />
    </div>
  );
}
