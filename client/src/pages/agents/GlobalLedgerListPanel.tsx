import { LedgerDragHandle, type MoveAccount } from "./LedgerDragHandle";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui/search-field";
import { LoadingState } from "@/components/ui/page-state";
import {
  filterGlobalLedgerZeroBalances,
  isGlobalLedgerZeroBalance,
  type GlobalLedgerGroup,
} from "@shared/globalLedgerPolicy";
import type { GlobalAccount as Account } from "./useGlobalLedger";
import {
  AccountActionsMenu,
  AccountAvatar,
  AccountBalance,
  EmptyAccounts,
  ExpandAllButtons,
  GroupFilterRow,
  SectionToggle,
  ShareLegacySelections,
  type LedgerSection,
} from "./GlobalLedgerListParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, agentsText } from "@/i18n/catalog/agents";

interface Props {
  agentAccounts: Account[];
  hasAnyAgents: boolean;
  loading: boolean;
  loadError?: React.ReactNode;
  search: string;
  onSearchChange: (value: string) => void;
  selectedAccountId: string | null;
  onSelect: (account: Account) => void;
  onRemove: (accountId: string) => Promise<void>;
  onMove: MoveAccount;
  formatAmount: (value: number) => string;
  onOpenAddDialog: () => void;
  groups: GlobalLedgerGroup[];
  groupFilter: string;
  onGroupFilterChange: (value: string) => void;
  canManage: boolean;
  canAdd: boolean;
  busy: boolean;
  onManageGroups: () => void;
  legacyCount: number;
  onImport: () => Promise<void>;
  phone?: boolean;
}

function AccountRow({
  account,
  selected,
  groups,
  busy,
  formatAmount,
  onSelect,
  onRemove,
  onMove,
}: {
  account: Account;
  selected: boolean;
  groups: GlobalLedgerGroup[];
  busy: boolean;
  formatAmount: (value: number) => string;
  onSelect: Props["onSelect"];
  onRemove: Props["onRemove"];
  onMove: Props["onMove"];
}) {
  return (
    <div
      className={
        "group rounded-lg border px-2 py-1.5 transition-colors " +
        (selected
          ? "border-primary/70 bg-primary/10 shadow-sm ring-1 ring-primary/30"
          : "border-transparent hover:border-primary/30 hover:bg-primary/5")
      }
      data-ledger-key={account.id}
      data-ledger-group={account.groupId ?? ""}
      data-testid={"agent-row-" + account.id}
    >
      <div className="flex min-w-0 items-center gap-1">
        {account.canManage && <LedgerDragHandle {...{ account, busy, onMove }} />}
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onSelect(account)}
          data-testid={"button-select-agent-" + account.id}
        >
          <AccountAvatar account={account} selected={selected} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight" title={account.name}>
              {account.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">{account.sourceCompanyName}</p>
          </div>
          <AccountBalance account={account} formatAmount={formatAmount} />
        </button>
        {account.canManage && <AccountActionsMenu {...{ account, groups, busy, onMove, onRemove }} />}
      </div>
    </div>
  );
}

/** Accounts per group, then Ungrouped; empty groups are not shown. */
function ledgerSections(groups: GlobalLedgerGroup[], accounts: Account[]): LedgerSection[] {
  const sections: LedgerSection[] = groups
    .map((group) => ({ ...group, accounts: accounts.filter((account) => account.groupId === group.id) }))
    .filter((group) => group.accounts.length > 0);
  const ungrouped = accounts.filter((account) => !account.groupId);
  if (ungrouped.length) sections.push({ id: "", name: agentsText("agents.ungrouped"), accounts: ungrouped });
  return sections;
}

/** Presentation state only: expanding groups never changes saved accounts or group assignments. */
function useSectionVisibility(
  search: string,
  onSearchChange: (value: string) => void,
  onGroupFilterChange: (value: string) => void
) {
  // Start collapsed each time the ledger is opened.
  const [showAll, setShowAll] = useState(false);
  const [showZero, setShowZero] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const isExpanded = (id: string) => overrides[id || "ungrouped"] ?? showAll;
  function setAll(expanded: boolean) {
    setShowAll(expanded);
    setOverrides({});
  }
  return {
    showZero,
    isExpanded,
    setAll,
    toggle: (id: string) => setOverrides((previous) => ({ ...previous, [id || "ungrouped"]: !isExpanded(id) })),
    // Reveal matching rows while searching, then restore the collapsed view.
    changeSearch(value: string) {
      setAll(!!value.trim());
      onSearchChange(value);
    },
    changeGroupFilter(value: string) {
      setAll(value !== "all" || !!search.trim());
      onGroupFilterChange(value);
    },
    // Reveal every matching group when zero balances are requested, without
    // changing the existing group filter or any shared selections.
    toggleZero() {
      setShowZero(!showZero);
      if (!showZero) setAll(true);
    },
  };
}

export function GlobalLedgerListPanel({
  agentAccounts,
  hasAnyAgents,
  loading,
  loadError,
  search,
  onSearchChange,
  selectedAccountId,
  onSelect,
  onRemove,
  onMove,
  formatAmount,
  onOpenAddDialog,
  groups,
  groupFilter,
  onGroupFilterChange,
  canManage,
  canAdd,
  busy,
  onManageGroups,
  legacyCount,
  onImport,
  phone = false,
}: Props) {
  const { t } = useModuleTranslation(agentsCatalog);
  const view = useSectionVisibility(search, onSearchChange, onGroupFilterChange);
  const zeroCount = agentAccounts.filter((account) => isGlobalLedgerZeroBalance(account.balance)).length;
  const visibleAccounts = filterGlobalLedgerZeroBalances(agentAccounts, view.showZero);
  const sections = ledgerSections(groups, visibleAccounts);
  const rowProps = { groups, busy, formatAmount, onSelect, onRemove, onMove };
  return (
    <div
      className={
        phone
          ? "flex w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card"
          : "flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card max-md:max-h-[min(50dvh,32rem)] max-md:flex-none"
      }
      data-testid="agent-list-panel"
    >
      <div className="space-y-3 border-b p-3 sm:p-4">
        <PageHeader title={t("agents.globalLedgerLabel")} showBackButton={false} showCursorNavButtons={false}>
          {canAdd && (
            <Button size="sm" disabled={busy} onClick={onOpenAddDialog} data-testid="button-add-agent">
              <Plus className="h-4 w-4" />
              {t("agents.addAccountLabel")}
            </Button>
          )}
        </PageHeader>
        <GroupFilterRow
          {...{ canManage, busy, groups, groupFilter, onManageGroups }}
          onChange={view.changeGroupFilter}
        />
        <SearchNameGroupSection search={search} view={view} />
        <Button
          type="button"
          size="sm"
          variant={view.showZero ? "secondary" : "outline"}
          className="w-full"
          aria-pressed={view.showZero}
          data-testid="global-ledger-show-zero"
          onClick={view.toggleZero}
        >
          {view.showZero ? t("agents.hide0") : t("agents.show0")} ({zeroCount})
        </Button>
        <ExpandAllButtons sections={sections} isExpanded={view.isExpanded} setAll={view.setAll} />
        {canManage && legacyCount > 0 && <ShareLegacySelections count={legacyCount} busy={busy} onImport={onImport} />}
      </div>
      <div className={phone ? "space-y-2 px-2 py-3" : "min-h-0 flex-1 space-y-2 overflow-y-auto px-2 py-3"}>
        {loadError}
        {loading ? (
          <LoadingState title={t("agents.loadingAccounts")} />
        ) : !visibleAccounts.length ? (
          !loadError && <EmptyAccounts zeroHidden={!view.showZero && zeroCount > 0} hasAnyAgents={hasAnyAgents} />
        ) : (
          sections.map((section) => (
            <section key={section.id || "ungrouped"} className="rounded-lg border">
              <SectionToggle
                section={section}
                expanded={view.isExpanded(section.id)}
                onToggle={() => view.toggle(section.id)}
              />
              <div id={"global-ledger-section-" + (section.id || "ungrouped")} hidden={!view.isExpanded(section.id)}>
                {view.isExpanded(section.id) && (
                  <div className="space-y-1 border-t p-1">
                    {section.accounts.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        selected={selectedAccountId === account.id}
                        {...rowProps}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function SearchNameGroupSection({
  search,
  view,
}: {
  search: Props["search"];
  view: ReturnType<typeof useSectionVisibility>;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <SearchField
      value={search}
      onValueChange={view.changeSearch}
      placeholder={t("agents.searchNameGroup")}
      data-testid="input-agent-search"
    />
  );
}
