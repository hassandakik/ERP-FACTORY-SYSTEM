import { FileText, Landmark, Package, Wallet, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import type { Account } from "../types";
import { calculateNetAccountTotal, formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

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
    title: "Asset Accounts",
    totalLabel: "Total",
    empty: "No asset accounts found",
    Icon: Package,
    iconClasses: "bg-primary/10 text-primary",
  },
  liabilities: {
    list: "liabilityAccounts",
    title: "Liability Accounts",
    totalLabel: "Total",
    empty: "No liability accounts found",
    Icon: FileText,
    iconClasses: "bg-destructive/10 text-destructive",
  },
  cash: {
    list: "cashAccounts",
    title: "Cash Accounts",
    totalLabel: "Total Cash",
    empty: "No cash accounts found",
    Icon: Wallet,
    iconClasses: "bg-success-soft text-success-soft-foreground",
  },
  "loans-banks": {
    list: "loansBanksAccounts",
    title: "Loans & Bank Accounts",
    totalLabel: "Total Balance",
    empty: "No loan or bank accounts found",
    Icon: Landmark,
    iconClasses: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
};

const totalColor = (total: number) => (total < 0 ? "text-destructive-soft-foreground" : "");

/** The account balances of the open Assets, Liabilities, Cash or Loans / Banks section. */
export function BalanceSectionsPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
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
            <p className={`text-2xl font-bold font-mono tabular-nums ${totalColor(total)}`}>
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
          <ErrorState onAction={() => void refetchAccounts()} actionLabel="Try again" />
        ) : accounts.length === 0 ? (
          <EmptyState title={section.empty} />
        ) : (
          <BalanceTable
            accounts={accounts}
            total={total}
            totalLabel={section.totalLabel}
            renderAccounts={analytics.renderHierarchicalAccounts}
          />
        )}
      </CardContent>
    </Card>
  );
}

function BalanceTable({
  accounts,
  total,
  totalLabel,
  renderAccounts,
}: {
  accounts: Account[];
  total: number;
  totalLabel: string;
  renderAccounts: AnalyticsLegacyState["renderHierarchicalAccounts"];
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="table-responsive">
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>{t("analytics.accountName")}</TableHead>
            <TableHead className="text-end">{t("analytics.balance")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{renderAccounts(accounts)}</TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">{totalLabel}</TableCell>
            <TableCell className={`text-end font-bold font-mono ${totalColor(total)}`}>
              {formatSignedSmartCurrency(total)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
