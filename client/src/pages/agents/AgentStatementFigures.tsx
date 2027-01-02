import { FileText, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

/** What the account opened with, what moved in the period, and what it closes with. */
export function AgentStatementFigures({
  openingBalance,
  openingSide,
  periodDebit,
  periodCredit,
  closingBalance,
  closingSide,
  formatAmount,
}: {
  openingBalance: number;
  openingSide: string;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  closingSide: string;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard
        filled
        compact
        tone="default"
        icon={FileText}
        title={t("agents.opening")}
        value={formatAmount(Math.abs(openingBalance))}
        hint={openingSide}
      />
      <StatCard
        filled
        compact
        tone="success"
        icon={TrendingUp}
        title={t("agents.debit")}
        value={formatAmount(periodDebit)}
        hint={t("agents.thisPeriod")}
      />
      <StatCard
        filled
        compact
        tone="warning"
        icon={TrendingDown}
        title={t("agents.credit")}
        value={formatAmount(periodCredit)}
        hint={t("agents.thisPeriod")}
      />
      <StatCard
        filled
        compact
        icon={Wallet}
        title={t("agents.closing")}
        value={formatAmount(Math.abs(closingBalance))}
        hint={closingSide}
      />
    </div>
  );
}
