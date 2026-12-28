import { ArrowDownRight, ArrowUpRight, BookOpen, Users } from "lucide-react";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { EmptyState } from "@/components/ui/page-state";
import { drCrClass } from "@/lib/balanceSide";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";
import type { Account } from "./agentStatementMath";

const LARGEST_BALANCES = 6;

const isCredit = (account: Account) => account.balanceSide?.toLowerCase() === "cr";
const magnitude = (account: Account) => Math.abs(account.balance);
const totalOf = (accounts: Account[]) => accounts.reduce((sum, account) => sum + magnitude(account), 0);

/** Shown until an agent is picked: what all agents owe or are owed, and the largest balances. */
export function AgentLedgerOverview({
  accounts,
  loading,
  formatAmount,
  onSelect,
}: {
  accounts: Account[];
  loading: boolean;
  formatAmount: (value: number) => string;
  onSelect: (account: Account) => void;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  const open = accounts.filter((account) => account.balance !== 0);
  const largest = [...open].sort((a, b) => magnitude(b) - magnitude(a)).slice(0, LARGEST_BALANCES);
  return (
    <div className="space-y-4" data-testid="agent-ledger-overview">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard compact title={t("agents.agentsListed")} value={accounts.length} icon={Users} loading={loading} />
        <StatCard
          compact
          title={t("agents.totalDebitBalance")}
          value={formatAmount(totalOf(open.filter((account) => !isCredit(account))))}
          icon={ArrowUpRight}
          tone="success"
          valueTone="success"
          loading={loading}
        />
        <StatCard
          compact
          title={t("agents.totalCreditBalance")}
          value={formatAmount(totalOf(open.filter(isCredit)))}
          icon={ArrowDownRight}
          tone="destructive"
          valueTone="destructive"
          loading={loading}
        />
      </div>
      {largest.length > 0 && (
        <SectionCard title={t("agents.largestBalances")} noPadding>
          <ul className="divide-y border-t">
            {largest.map((account) => (
              <li key={account.id}>
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center justify-between gap-3 px-6 py-3 text-start text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => onSelect(account)}
                  data-testid={`button-largest-agent-${account.id}`}
                >
                  <span className="min-w-0 truncate font-medium">{account.name}</span>
                  <span className={`shrink-0 font-mono font-semibold tabular-nums ${drCrClass(account.balanceSide)}`}>
                    {formatAmount(magnitude(account))} {account.balanceSide ?? ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <div className="rounded-xl border bg-card">
        <EmptyState icon={BookOpen} title={t("agents.noAgentSelected")} description={t("agents.pickAgentListView")} />
      </div>
    </div>
  );
}
