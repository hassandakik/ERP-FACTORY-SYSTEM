/**
 * Agent list panel (left side of the Agent Ledger page).
 *
 * The shared page header keeps agent selection, add/remove controls,
 * search behavior, and test ids consistent across both modes.
 */
import { Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SURFACE_CLASS } from "@/components/pageLook";
import { avatarColor, initials as initialsOf } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import type { Account } from "./agentStatementMath";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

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
  phone = false,
}: AgentListPanelProps) {
  const { t } = useModuleTranslation(agentsCatalog);

  return (
    <div
      className={
        phone
          ? cn(SURFACE_CLASS, "flex w-full min-w-0 flex-col")
          : cn(
              SURFACE_CLASS,
              "flex h-full w-80 shrink-0 flex-col max-md:max-h-[min(42dvh,22rem)] max-md:w-full max-md:flex-none"
            )
      }
      data-testid="agent-list-panel"
    >
      <div className="border-b p-3">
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
            const initials = initialsOf(account.name);
            const isCr = account.balanceSide?.toLowerCase() === "cr";
            return (
              <div
                key={account.id}
                className={cn(
                  "group flex cursor-pointer items-center gap-2.5 rounded-lg border-s-[3px] p-2.5 transition-colors",
                  isSelected ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/60"
                )}
                data-testid={`agent-row-${account.id}`}
              >
                {/* Avatar */}
                <button
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 rounded-lg"
                  onClick={() => onSelect(account)}
                  data-testid={`button-select-agent-${account.id}`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${avatarColor(account.name)}`}
                  >
                    {initials || "—"}
                  </div>
                  <AgentSummary account={account} isCr={isCr} formatAmount={formatAmount} />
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

function AgentSummary({
  account,
  isCr,
  formatAmount,
}: {
  account: Account;
  isCr: boolean;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <p className="truncate text-sm font-semibold leading-tight text-foreground">{account.name}</p>
      {account.balance !== 0 ? (
        <p
          className={`shrink-0 text-end text-sm font-semibold tabular-nums ${isCr ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
        >
          {formatAmount(Math.abs(account.balance))}
          <span className="block text-xs font-normal text-muted-foreground">{account.balanceSide ?? ""}</span>
        </p>
      ) : (
        <p className="shrink-0 text-xs text-muted-foreground">{t("agents.t0Settled")}</p>
      )}
    </div>
  );
}
