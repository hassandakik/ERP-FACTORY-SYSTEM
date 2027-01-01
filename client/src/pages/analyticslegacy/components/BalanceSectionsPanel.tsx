import { FileText, Landmark, Package, Wallet, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { AccountLinesTable, negativeColor } from "./AccountLinesTable";
import { calculateNetAccountTotal, formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

interface BalanceSection {
  list: "assetAccounts" | "liabilityAccounts" | "cashAccounts" | "loansBanksAccounts";
  title: string;
  totalLabel: string;
  empty: string;
  Icon: LucideIcon;
  iconClasses: string;
}

const BALANCE_SECTIONS: Partial<Record<string, BalanceSection>> = {
  assets: {
    list: "assetAccounts",
    get title() {
      return analyticsText("analytics.assetAccounts");
    },
    get totalLabel() {
      return analyticsText("analytics.total2");
    },
    get empty() {
      return analyticsText("analytics.noAssetAccountsFound");
    },
    Icon: Package,
    iconClasses: "bg-primary/10 text-primary",
  },
  liabilities: {
    list: "liabilityAccounts",
    get title() {
      return analyticsText("analytics.liabilityAccounts");
    },
    get totalLabel() {
      return analyticsText("analytics.total2");
    },
    get empty() {
      return analyticsText("analytics.noLiabilityAccountsFound");
    },
    Icon: FileText,
    iconClasses: "bg-destructive/10 text-destructive",
  },
  cash: {
    list: "cashAccounts",
    get title() {
      return analyticsText("analytics.cashAccounts");
    },
    get totalLabel() {
      return analyticsText("analytics.totalCash");
    },
    get empty() {
      return analyticsText("analytics.noCashAccountsFound");
    },
    Icon: Wallet,
    iconClasses: "bg-success-soft text-success-soft-foreground",
  },
  "loans-banks": {
    list: "loansBanksAccounts",
    get title() {
      return analyticsText("analytics.loansBankAccounts");
    },
    get totalLabel() {
      return analyticsText("analytics.totalBalance");
    },
    get empty() {
      return analyticsText("analytics.noLoanOrBank");
    },
    Icon: Landmark,
    iconClasses: "bg-brand/10 text-brand-soft-foreground",
  },
};

/** The account balances of the open Assets, Liabilities, Cash or Loans / Banks section. */
export function BalanceSectionsPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { accountsLoading, accountsFailed, activeSection, refetchAccounts } = analytics;
  const section = BALANCE_SECTIONS[activeSection];
  if (!section) return null;
  const accounts = analytics[section.list];
  const total = calculateNetAccountTotal(accounts);
  const { Icon } = section;
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className={`flex h-8 w-8 items-center justify-center rounded-md ${section.iconClasses}`}>
              <Icon className="h-4 w-4" />
            </div>
            <h4 className="font-semibold text-base">{section.title}</h4>
          </div>
          <div className="text-end">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {section.totalLabel}
            </p>
            <p className={`text-2xl font-bold font-mono tabular-nums ${negativeColor(total)}`}>
              {accountsFailed ? "—" : formatSignedSmartCurrency(total)}
            </p>
          </div>
        </div>
        {accountsLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : accountsFailed ? (
          <ErrorState onAction={() => void refetchAccounts()} actionLabel={t("analytics.tryAgain")} />
        ) : accounts.length === 0 ? (
          <EmptyState title={section.empty} />
        ) : (
          <AccountLinesTable
            lines={analytics.hierarchicalAccountLines(accounts)}
            balanceHeading={t("analytics.balance")}
            total={total}
            totalLabel={section.totalLabel}
          />
        )}
      </CardContent>
    </Card>
  );
}
