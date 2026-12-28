/**
 * Agent list panel (left side of the Agent Ledger page).
 *
 * The shared page header keeps agent selection, add/remove controls,
 * search behavior, and test ids consistent across both modes.
 */
import { Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import type { Account } from "./agentStatementMath";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

/** Title of the page: above both panes on a desktop, on top of the list on a phone. */
export function AgentLedgerHeader({ onOpenAddDialog }: { onOpenAddDialog: () => void }) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <PageHeader
      title={t("agents.agentListPanel.agentLedger")}
      subtitle={t("agents.balancesAndStatements")}
      showBackButton={false}
      showCursorNavButtons={false}
    >
      <Button onClick={onOpenAddDialog} data-testid="button-add-agent">
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("agents.addAccount")}
      </Button>
    </PageHeader>
  );
}

interface AgentListPanelProps {
  agentAccounts: Account[];
  hasAnyAgents: boolean;
  loading: boolean;
  loadError?: React.ReactNode;
  search: string;
  onSearchChange: (value: string) => void;
  selectedAccountId: string | null;
  onSelect: (account: Account) => void;
  onRemove: (accountId: string) => void | Promise<void>;
  formatAmount: (value: number) => string;
  onOpenAddDialog: () => void;
  /** Phone layout: the list is the whole screen; tapping an agent opens the statement. */
  phone?: boolean;
}

export function AgentListPanel({
  agentAccounts,
  hasAnyAgents,
  loading,
  loadError,
  search,
  onSearchChange,
  selectedAccountId,
  onSelect,
  onRemove,
  formatAmount,
  onOpenAddDialog,
  phone = false,
}: AgentListPanelProps) {
  const { t } = useModuleTranslation(agentsCatalog);

  return (
    <div
      className={
        phone
          ? "flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card"
          : "flex h-full w-80 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card max-md:max-h-[min(42dvh,22rem)] max-md:w-full max-md:flex-none"
      }
      data-testid="agent-list-panel"
    >
      <div className="space-y-3 border-b p-3">
        {phone && <AgentLedgerHeader onOpenAddDialog={onOpenAddDialog} />}
        <SearchField
          value={search}
          onValueChange={onSearchChange}
          placeholder={t("agents.searchAgents")}
          data-testid="input-agent-search"
        />
      </div>

      {/* Agent list */}
      <div className={phone ? "space-y-1 px-2 py-3" : "flex-1 space-y-1 overflow-y-auto px-2 py-3"}>
        {loadError}
        {loading ? (
          <LoadingState title={t("agents.loadingAgents")} />
        ) : agentAccounts.length === 0 ? (
          !loadError && (
            <EmptyState
              icon={Users}
              title={hasAnyAgents ? t("agents.noResults") : t("agents.noAgentsYet")}
              description={hasAnyAgents ? t("agents.tryADifferentSearch") : t("agents.useAddAccountTo")}
            />
          )
        ) : (
          agentAccounts.map((account) => {
            const isSelected = selectedAccountId === account.id;
            const initials = account.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join("")
              .toUpperCase();
            const isCr = account.balanceSide?.toLowerCase() === "cr";
            return (
              <div
                key={account.id}
                className={`group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 transition-all duration-150
                  ${
                    isSelected
                      ? "border-blue-400/70 bg-blue-100 shadow-sm ring-1 ring-blue-500/30 dark:border-blue-500/80 dark:bg-primary dark:shadow-[0_0_16px_rgba(37,99,235,0.16)] dark:ring-blue-400/30"
                      : "border-transparent hover:border-blue-200 hover:bg-blue-50/60 dark:hover:border-blue-400/20 dark:hover:bg-blue-400/10"
                  }`}
                data-testid={`agent-row-${account.id}`}
              >
                {/* Avatar */}
                <button
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 rounded-lg"
                  onClick={() => onSelect(account)}
                  data-testid={`button-select-agent-${account.id}`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold shadow-sm
                    ${
                      isSelected
                        ? "bg-blue-600 text-white dark:bg-blue-500 dark:text-white"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {initials || "—"}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold leading-tight text-foreground">{account.name}</p>
                    {account.balance !== 0 ? (
                      <p
                        className={`text-xs tabular-nums font-mono mt-0.5 ${isCr ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
                      >
                        {formatAmount(Math.abs(account.balance))}{" "}
                        <span className="font-sans font-medium">{account.balanceSide ?? ""}</span>
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-0.5">{t("agents.t0Settled")}</p>
                    )}
                  </div>
                </button>
                <ConfirmDialog
                  title={t("agents.removeFromAgentLedger")}
                  description={t("agents.thisRemovesTheAccountFromThe")}
                  confirmText={t("agents.remove")}
                  onConfirm={() => onRemove(account.id)}
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="shrink-0 text-muted-foreground opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100"
                      data-testid={`button-remove-agent-${account.id}`}
                      aria-label={t("agents.removeFromAgentLedger2", { name: account.name })}
                      title={t("agents.removeFromAgentLedger")}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  }
                >
                  <p className="text-sm font-medium">{account.name}</p>
                </ConfirmDialog>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
