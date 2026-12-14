import { FolderOpen, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import type { GlobalLedgerGroup } from "@shared/globalLedgerPolicy";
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

function AccountRow({ account, selected, groups, busy, formatAmount, onSelect, onRemove, onMove }: {
  account: Account; selected: boolean; groups: GlobalLedgerGroup[]; busy: boolean;
  formatAmount: (value: number) => string;
  onSelect: Props["onSelect"]; onRemove: Props["onRemove"]; onMove: Props["onMove"];
}) {
  const initials = account.name.split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const isCr = account.balanceSide?.toLowerCase() === "cr";
  const amount = Number(account.balance);
  return (
    <div className={"group rounded-xl border p-2.5 transition-colors " + (selected
      ? "border-blue-400/70 bg-blue-100 shadow-sm ring-1 ring-blue-500/30 dark:border-blue-500/80 dark:bg-primary"
      : "border-transparent hover:border-blue-200 hover:bg-blue-50/60 dark:hover:border-blue-400/20 dark:hover:bg-blue-400/10")}
      data-testid={"agent-row-" + account.id}>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          onClick={() => onSelect(account)} data-testid={"button-select-agent-" + account.id}>
          <div className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold shadow-sm " + (selected ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground")}>
            {initials || "—"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight" title={account.name}>{account.name}</p>
            <p className="truncate text-xs text-muted-foreground">{account.sourceCompanyName}</p>
            {amount !== 0 ? (
              <p className={"mt-0.5 font-mono text-xs tabular-nums " + (isCr ? "text-destructive-soft-foreground" : "text-success-soft-foreground")}>
                {formatAmount(Math.abs(amount))} <span className="font-sans font-medium">{account.balanceSide ?? ""}</span>
              </p>
            ) : <p className="mt-0.5 text-xs text-muted-foreground">$0 — settled</p>}
          </div>
        </button>
        {account.canManage && (
          <ConfirmDialog title="Remove from Global Ledger"
            description="This removes the account from the shared Global Ledger for everyone. The actual account and its transactions will remain."
            confirmText="Remove" onConfirm={() => onRemove(account.id)}
            trigger={<Button type="button" variant="ghost" size="icon" disabled={busy} className="shrink-0 text-muted-foreground"
              data-testid={"button-remove-agent-" + account.id} aria-label={"Remove " + account.name + " from Global Ledger"}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></Button>}>
            <p className="text-sm font-medium">{account.name} — {account.sourceCompanyName}</p>
          </ConfirmDialog>
        )}
      </div>
      {account.canManage && groups.length > 0 && (
        <label className="mt-2 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">Group</span>
          <select className="min-w-0 flex-1 rounded-md border bg-background p-1 text-foreground"
            aria-label={"Group for " + account.name + " in " + account.sourceCompanyName}
            value={account.groupId ?? ""} disabled={busy}
            onChange={event => { void onMove(account.id, event.target.value || null).catch(() => undefined); }}>
            <option value="">Ungrouped</option>
            {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

export function GlobalLedgerListPanel({
  agentAccounts, hasAnyAgents, loading, loadError, search, onSearchChange, selectedAccountId, onSelect,
  onRemove, onMove, formatAmount, onOpenAddDialog, groups, groupFilter, onGroupFilterChange,
  canManage, canAdd, busy, onManageGroups, legacyCount, onImport, phone = false,
}: Props) {
  const sections = groups.map(group => ({ ...group, accounts: agentAccounts.filter(account => account.groupId === group.id) }))
    .filter(group => group.accounts.length > 0);
  const ungrouped = agentAccounts.filter(account => !account.groupId);
  if (ungrouped.length) sections.push({ id: "", name: "Ungrouped", accounts: ungrouped });
  return (
    <div className={phone ? "flex w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card"
      : "flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card max-md:max-h-[min(50dvh,32rem)] max-md:flex-none"}
      data-testid="agent-list-panel">
      <div className="space-y-3 border-b p-3 sm:p-4">
        <PageHeader title="Global Ledger" showBackButton={false} showCursorNavButtons={false}>
          {canAdd && <Button size="sm" disabled={busy} onClick={onOpenAddDialog} data-testid="button-add-agent"><Plus className="h-4 w-4" />Add Account</Button>}
        </PageHeader>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && <Button size="sm" variant="outline" disabled={busy} onClick={onManageGroups}><FolderOpen className="h-4 w-4" />Groups</Button>}
          <select className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm" aria-label="Filter by account group" value={groupFilter}
            onChange={event => onGroupFilterChange(event.target.value)}>
            <option value="all">All groups</option>
            <option value="ungrouped">Ungrouped</option>
            {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </div>
        <SearchField value={search} onValueChange={onSearchChange}
          placeholder="Search name, group, amount, company…" data-testid="input-agent-search" />
        {canManage && legacyCount > 0 && (
          <ConfirmDialog title="Share your previous account selections?"
            description="These accounts were previously saved only in this browser. Add them to the shared Global Ledger for authorized users?"
            confirmText="Share accounts" onConfirm={onImport}
            trigger={<Button size="sm" variant="outline" disabled={busy}>Share previous selections ({legacyCount})</Button>} />
        )}
      </div>
      <div className={phone ? "space-y-2 px-2 py-3" : "min-h-0 flex-1 space-y-2 overflow-y-auto px-2 py-3"}>
        {loadError}
        {loading ? <LoadingState title="Loading accounts…" /> : !agentAccounts.length ? (
          !loadError && <EmptyState icon={Users} title={hasAnyAgents ? "No results" : "No accounts yet"}
            description={hasAnyAgents ? "Try a different search or group." : "Use Add Account to select accounts from different companies."} />
        ) : sections.map(section => (
          <section key={section.id || "ungrouped"}>
            <h3 className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.name} ({section.accounts.length})</h3>
            <div className="space-y-1">
              {section.accounts.map(account => <AccountRow key={account.id} account={account} selected={selectedAccountId === account.id}
                groups={groups} busy={busy} formatAmount={formatAmount} onSelect={onSelect} onRemove={onRemove} onMove={onMove} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
