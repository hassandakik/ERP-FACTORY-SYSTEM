import { SURFACE_CLASS } from "@/components/pageLook";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { AccountLinesTable, negativeColor } from "./AccountLinesTable";
import { calculateNetAccountTotal, formatSignedSmartCurrency } from "../accountMath";
import type { AccountLine } from "../useAccountLines";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

interface BalanceSection {
  list: "assetAccounts" | "liabilityAccounts" | "cashAccounts" | "loansBanksAccounts";
  title: string;
  totalLabel: string;
  empty: string;
}

const BALANCE_SECTIONS: Partial<Record<string, BalanceSection>> = {
  assets: {
    list: "assetAccounts",
    get title() {
      return analyticsText("analytics.whereAssetsAre");
    },
    get totalLabel() {
      return analyticsText("analytics.total2");
    },
    get empty() {
      return analyticsText("analytics.noAssetAccountsFound");
    },
  },
  liabilities: {
    list: "liabilityAccounts",
    get title() {
      return analyticsText("analytics.largestLiabilities");
    },
    get totalLabel() {
      return analyticsText("analytics.total2");
    },
    get empty() {
      return analyticsText("analytics.noLiabilityAccountsFound");
    },
  },
  cash: {
    list: "cashAccounts",
    get title() {
      return analyticsText("analytics.whereCashIs");
    },
    get totalLabel() {
      return analyticsText("analytics.totalCash");
    },
    get empty() {
      return analyticsText("analytics.noCashAccountsFound");
    },
  },
  "loans-banks": {
    list: "loansBanksAccounts",
    get title() {
      return analyticsText("analytics.loansAndBanksLargest");
    },
    get totalLabel() {
      return analyticsText("analytics.totalBalance");
    },
    get empty() {
      return analyticsText("analytics.noLoanOrBank");
    },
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
  const lines = analytics.hierarchicalAccountLines(accounts);
  return (
    <>
      <section className={SURFACE_CLASS} aria-label={section.title}>
        <div className="flex items-center justify-between gap-3 border-b px-4 py-4">
          <h2 className="text-sm font-semibold">{section.title}</h2>
          <p className={`text-lg font-semibold tabular-nums ${negativeColor(total)}`}>
            {accountsFailed ? "—" : formatSignedSmartCurrency(total)}
          </p>
        </div>
        {accountsLoading ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : accountsFailed ? (
          <ErrorState onAction={() => void refetchAccounts()} actionLabel={t("analytics.tryAgain")} className="m-4" />
        ) : accounts.length === 0 ? (
          <EmptyState title={section.empty} className="m-4" />
        ) : (
          <LargestBalances lines={lines} />
        )}
      </section>
      {!accountsLoading && !accountsFailed && accounts.length > 0 && (
        <section className={SURFACE_CLASS}>
          <AccountLinesTable
            lines={lines}
            balanceHeading={t("analytics.balance")}
            total={total}
            totalLabel={section.totalLabel}
            showShare
          />
        </section>
      )}
    </>
  );
}

const BARS = 6;

/** The largest balances of the section as bars, longest first. */
function LargestBalances({ lines }: { lines: readonly AccountLine[] }) {
  const top = lines
    .filter((line) => line.depth === 0)
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
    .slice(0, BARS);
  const longest = Math.abs(top[0]?.balance ?? 0);
  return (
    <ul className="space-y-4 p-4" data-testid="analytics-largest-balances">
      {top.map((line) => (
        <li key={line.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{line.name}</span>
            <span className={`font-semibold tabular-nums ${negativeColor(line.balance)}`}>
              {formatSignedSmartCurrency(line.balance)}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${longest > 0 ? (Math.abs(line.balance) / longest) * 100 : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
