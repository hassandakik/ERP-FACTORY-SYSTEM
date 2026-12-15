import { useState } from "react";
import { ChevronDown, ChevronRight, FolderOpen, FolderInput, MoreHorizontal, Plus, Trash2, Users } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import {
  filterGlobalLedgerZeroBalances,
  isGlobalLedgerZeroBalance,
  type GlobalLedgerGroup,
} from "@shared/globalLedgerPolicy";
import type { GlobalAccount as Account } from "./useGlobalLedger";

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
  onMove: (accountId: string, groupId: string | null) => Promise<void>;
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

type RowActions = Pick<Props, "onRemove" | "onMove"> & { account: Account; groups: GlobalLedgerGroup[]; busy: boolean };

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function AccountBalance({
  amount,
  isCr,
  side,
  formatAmount,
}: {
  amount: number;
  isCr: boolean;
  side: string;
  formatAmount: Props["formatAmount"];
}) {
  if (amount === 0)
    return <span className="shrink-0 whitespace-nowrap text-end text-xs text-muted-foreground">{formatAmount(0)}</span>;
  return (
    <span
      className={
        "shrink-0 whitespace-nowrap text-end font-mono text-xs tabular-nums " +
        (isCr ? "text-destructive-soft-foreground" : "text-success-soft-foreground")
      }
    >
      {formatAmount(Math.abs(amount))} <span className="font-sans font-medium">{side}</span>
    </span>
  );
}

function MoveToGroupMenu({ account, groups, onMove }: Omit<RowActions, "busy" | "onRemove">) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <FolderInput className="h-4 w-4" aria-hidden="true" />
        Move to group
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={account.groupId ?? ""}
          onValueChange={(value) => {
            void onMove(account.id, value || null).catch(() => undefined);
          }}
        >
          <DropdownMenuRadioItem value="">Ungrouped</DropdownMenuRadioItem>
          {groups.map((group) => (
            <DropdownMenuRadioItem key={group.id} value={group.id}>
              {group.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function AccountActions({ account, groups, busy, onMove, onRemove }: RowActions) {
  const [removeOpen, setRemoveOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            className="h-7 w-7 shrink-0 text-muted-foreground"
            aria-label={"Actions for " + account.name}
            title="Account actions"
            data-testid={"global-ledger-account-actions-" + account.id}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-64">
          {groups.length > 0 && <MoveToGroupMenu account={account} groups={groups} onMove={onMove} />}
          <DropdownMenuItem
            className="text-destructive"
            data-testid={"button-remove-agent-" + account.id}
            onSelect={() => setRemoveOpen(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Remove from Global Ledger
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title="Remove from Global Ledger"
        description="This removes the account from the shared Global Ledger for everyone. The actual account and its transactions will remain."
        confirmText="Remove"
        onConfirm={() => onRemove(account.id)}
      >
        <p className="text-sm font-medium">
          {account.name} — {account.sourceCompanyName}
        </p>
      </ConfirmDialog>
    </>
  );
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
}: RowActions & { selected: boolean; formatAmount: Props["formatAmount"]; onSelect: Props["onSelect"] }) {
  const initials = initialsOf(account.name);
  const side = account.balanceSide?.toLowerCase();
  const isCr = side === "cr";
  const amount = Number(account.balance);
  const hasBalanceSide = Number.isFinite(amount) && amount !== 0 && (side === "dr" || side === "cr");
  const avatarTone = !hasBalanceSide
    ? "bg-muted text-muted-foreground"
    : isCr
      ? "bg-destructive-soft text-destructive-soft-foreground"
      : "bg-success-soft text-success-soft-foreground";
  return (
    <div
      className={
        "group rounded-lg border px-2 py-1.5 transition-colors " +
        (selected
          ? "border-primary/50 bg-primary/10 shadow-sm ring-1 ring-primary/30"
          : "border-transparent hover:border-primary/20 hover:bg-primary/5")
      }
      data-testid={"agent-row-" + account.id}
    >
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onSelect(account)}
          data-testid={"button-select-agent-" + account.id}
        >
          <div
            className={
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold shadow-sm " +
              avatarTone +
              (selected ? " ring-2 ring-primary/40" : "")
            }
          >
            {initials || "—"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight" title={account.name}>
              {account.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">{account.sourceCompanyName}</p>
          </div>
          <AccountBalance amount={amount} isCr={isCr} side={account.balanceSide ?? ""} formatAmount={formatAmount} />
        </button>
        {account.canManage && (
          <AccountActions account={account} groups={groups} busy={busy} onMove={onMove} onRemove={onRemove} />
        )}
      </div>
    </div>
  );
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
  // Presentation state only. Group visibility never modifies saved accounts or
  // group assignments. Start collapsed each time the ledger is opened.
  const [showAll, setShowAll] = useState(false);
  const [showZero, setShowZero] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const isExpanded = (id: string) => overrides[id || "ungrouped"] ?? showAll;
  function setAll(expanded: boolean) {
    setShowAll(expanded);
    setOverrides({});
  }
  function changeSearch(value: string) {
    // Reveal matching rows while searching, then restore the collapsed view.
    setAll(!!value.trim());
    onSearchChange(value);
  }
  function changeGroupFilter(value: string) {
    setAll(value !== "all" || !!search.trim());
    onGroupFilterChange(value);
  }
  const zeroCount = agentAccounts.filter((account) => isGlobalLedgerZeroBalance(account.balance)).length;
  const visibleAccounts = filterGlobalLedgerZeroBalances(agentAccounts, showZero);
  function toggleZero() {
    const next = !showZero;
    setShowZero(next);
    // Reveal every matching group when zero balances are requested, without
    // changing the existing group filter or any shared selections.
    if (next) setAll(true);
  }
  const sections = groups
    .map((group) => ({ ...group, accounts: visibleAccounts.filter((account) => account.groupId === group.id) }))
    .filter((group) => group.accounts.length > 0);
  const ungrouped = visibleAccounts.filter((account) => !account.groupId);
  if (ungrouped.length) sections.push({ id: "", name: "Ungrouped", accounts: ungrouped });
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
        <PageHeader title="Global Ledger" showBackButton={false} showCursorNavButtons={false}>
          {canAdd && (
            <Button size="sm" disabled={busy} onClick={onOpenAddDialog} data-testid="button-add-agent">
              <Plus className="h-4 w-4" />
              Add Account
            </Button>
          )}
        </PageHeader>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button size="sm" variant="outline" disabled={busy} onClick={onManageGroups}>
              <FolderOpen className="h-4 w-4" />
              Groups
            </Button>
          )}
          <select
            className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm"
            aria-label="Filter by account group"
            value={groupFilter}
            onChange={(event) => changeGroupFilter(event.target.value)}
          >
            <option value="all">All groups</option>
            <option value="ungrouped">Ungrouped</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </div>
        <SearchField
          value={search}
          onValueChange={changeSearch}
          placeholder="Search name, group, amount, company…"
          data-testid="input-agent-search"
        />
        <Button
          type="button"
          size="sm"
          variant={showZero ? "secondary" : "outline"}
          className="w-full"
          aria-pressed={showZero}
          data-testid="global-ledger-show-zero"
          onClick={toggleZero}
        >
          {showZero ? "Hide 0" : "Show 0"} ({zeroCount})
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAll(true)}
            data-testid="global-ledger-show-all"
            disabled={!sections.length || sections.every((section) => isExpanded(section.id))}
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            Show all
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAll(false)}
            data-testid="global-ledger-hide-all"
            disabled={!sections.some((section) => isExpanded(section.id))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
            Hide all
          </Button>
        </div>
        {canManage && legacyCount > 0 && (
          <ConfirmDialog
            title="Share your previous account selections?"
            description="These accounts were previously saved only in this browser. Add them to the shared Global Ledger for authorized users?"
            confirmText="Share accounts"
            onConfirm={onImport}
            trigger={
              <Button size="sm" variant="outline" disabled={busy}>
                Share previous selections ({legacyCount})
              </Button>
            }
          />
        )}
      </div>
      <div className={phone ? "space-y-2 px-2 py-3" : "min-h-0 flex-1 space-y-2 overflow-y-auto px-2 py-3"}>
        {loadError}
        {loading ? (
          <LoadingState title="Loading accounts…" />
        ) : !visibleAccounts.length ? (
          !loadError && (
            <EmptyState
              icon={Users}
              title={
                !showZero && zeroCount > 0
                  ? "Zero-balance accounts hidden"
                  : hasAnyAgents
                    ? "No results"
                    : "No accounts yet"
              }
              description={
                !showZero && zeroCount > 0
                  ? "Select Show 0 to display the hidden accounts."
                  : hasAnyAgents
                    ? "Try a different search or group."
                    : "Use Add Account to select accounts from different companies."
              }
            />
          )
        ) : (
          sections.map((section) => (
            <section key={section.id || "ungrouped"} className="rounded-lg border">
              <h3>
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2.5 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-expanded={isExpanded(section.id)}
                  aria-controls={"global-ledger-section-" + (section.id || "ungrouped")}
                  onClick={() =>
                    setOverrides((previous) => ({ ...previous, [section.id || "ungrouped"]: !isExpanded(section.id) }))
                  }
                  data-testid={"global-ledger-toggle-group-" + (section.id || "ungrouped")}
                >
                  {isExpanded(section.id) ? (
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1 truncate" title={section.name}>
                    {section.name}
                  </span>
                  <span className="shrink-0 tabular-nums">({section.accounts.length})</span>
                </button>
              </h3>
              <div id={"global-ledger-section-" + (section.id || "ungrouped")} hidden={!isExpanded(section.id)}>
                {isExpanded(section.id) && (
                  <div className="space-y-1 border-t p-1">
                    {section.accounts.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        selected={selectedAccountId === account.id}
                        groups={groups}
                        busy={busy}
                        formatAmount={formatAmount}
                        onSelect={onSelect}
                        onRemove={onRemove}
                        onMove={onMove}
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
