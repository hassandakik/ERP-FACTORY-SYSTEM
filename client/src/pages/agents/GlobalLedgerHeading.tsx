import { FolderOpen, Layers3, Plus, Scale, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";
import { sumRows } from "@/lib/sumRows";
import type { GlobalAccount } from "./useGlobalLedger";

/** The ledger's title and shared actions. */
export function GlobalLedgerHeading({
  canManage,
  canAdd,
  busy,
  onManageGroups,
  onOpenAddDialog,
}: {
  canManage: boolean;
  canAdd: boolean;
  busy: boolean;
  onManageGroups: () => void;
  onOpenAddDialog: () => void;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <QuietPageHeader title={t("agents.globalLedgerLabel")} subtitle={t("agents.globalLedgerSubtitle")}>
      {canManage && (
        <Button variant="outline" disabled={busy} onClick={onManageGroups}>
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
          {t("agents.groups")}
        </Button>
      )}
      {canAdd && (
        <Button disabled={busy} onClick={onOpenAddDialog} data-testid="button-add-agent">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("agents.addAccountLabel")}
        </Button>
      )}
    </QuietPageHeader>
  );
}

const onSide = (accounts: GlobalAccount[], side: "dr" | "cr") =>
  accounts.filter((account) => account.balanceSide?.toLowerCase() === side && Number(account.balance) !== 0);

/** What every account in the ledger adds up to, whatever the list is filtered to. */
export function GlobalLedgerFigures({
  accounts,
  formatAmount,
}: {
  accounts: GlobalAccount[];
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  const debtors = onSide(accounts, "dr");
  const creditors = onSide(accounts, "cr");
  const owedToYou = sumRows(debtors, (account) => Math.abs(Number(account.balance)));
  const owedByYou = sumRows(creditors, (account) => Math.abs(Number(account.balance)));
  const companies = new Set(accounts.map((account) => account.sourceCompanyId)).size;
  return (
    <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4" data-testid="global-ledger-figures">
      <StatCard
        filled
        compact
        tone="chart-4"
        icon={Layers3}
        title={t("agents.accountsCard")}
        value={accounts.length}
        hint={t("agents.companiesCount", { count: companies })}
      />
      <StatCard
        filled
        compact
        tone="success"
        icon={TrendingUp}
        title={t("agents.theyOweYou")}
        value={formatAmount(owedToYou)}
        hint={t("agents.accountsCount", { count: debtors.length })}
      />
      <StatCard
        filled
        compact
        tone="warning"
        icon={TrendingDown}
        title={t("agents.youOwe")}
        value={formatAmount(owedByYou)}
        hint={t("agents.accountsCount", { count: creditors.length })}
      />
      <StatCard
        filled
        compact
        icon={Scale}
        title={t("agents.difference")}
        value={formatAmount(Math.abs(owedToYou - owedByYou))}
        hint={owedToYou >= owedByYou ? t("agents.inYourFavour") : t("agents.againstYou")}
      />
    </div>
  );
}
