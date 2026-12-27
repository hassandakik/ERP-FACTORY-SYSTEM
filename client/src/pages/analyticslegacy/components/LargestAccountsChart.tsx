import { SectionCard } from "@/components/SectionCard";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";
import { formatSignedSmartCurrency } from "../accountMath";

export interface AccountAmount {
  id: string | number;
  name: string;
  amount: number;
}

const VISIBLE_ACCOUNTS = 8;

/**
 * The largest accounts of the open section as bars, so the shape of the total reads before the
 * full table. Every bar carries its name and signed amount; the table below holds all accounts.
 */
export function LargestAccountsChart({ accounts }: { accounts: AccountAmount[] }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const largest = accounts
    .filter((account) => Number.isFinite(account.amount) && account.amount !== 0)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .slice(0, VISIBLE_ACCOUNTS);
  // One bar compares nothing.
  if (largest.length < 2) return null;
  const longest = Math.abs(largest[0].amount);
  return (
    <SectionCard title={t("analytics.largestAccounts")} data-testid="analytics-largest-accounts">
      <ul className="grid gap-x-8 gap-y-3 xl:grid-cols-2">
        {largest.map((account) => {
          const amount = formatSignedSmartCurrency(account.amount);
          return (
            <li key={account.id} className="min-w-0 space-y-1" title={`${account.name}: ${amount}`}>
              <div className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{account.name}</span>
                <span className="shrink-0 font-mono font-medium tabular-nums">{amount}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-sm bg-muted" aria-hidden="true">
                <div
                  className={cn("h-full rounded-e-sm", account.amount < 0 ? "bg-destructive" : "bg-primary")}
                  style={{ width: `${Math.max((Math.abs(account.amount) / longest) * 100, 1)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
