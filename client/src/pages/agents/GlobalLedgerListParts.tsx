import { useState } from "react";
import { ChevronDown, ChevronRight, FolderInput, MoreHorizontal, Trash2, Users } from "lucide-react";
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
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/ui/page-state";
import type { GlobalLedgerGroup } from "@shared/globalLedgerPolicy";
import type { GlobalAccount as Account } from "./useGlobalLedger";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, agentsText } from "@/i18n/catalog/agents";
export { GroupFilterRow } from "./GroupFilterRow";

export type MoveAccount = (accountId: string, groupId: string | null) => Promise<void>;
export type RemoveAccount = (accountId: string) => Promise<void>;
export interface LedgerSection {
  id: string;
  name: string;
  accounts: Account[];
}

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function avatarTone(account: Account) {
  const side = account.balanceSide?.toLowerCase();
  const amount = Number(account.balance);
  if (!Number.isFinite(amount) || amount === 0 || (side !== "dr" && side !== "cr")) {
    return "bg-muted text-muted-foreground";
  }
  return side === "cr"
    ? "bg-destructive-soft text-destructive-soft-foreground"
    : "bg-success-soft text-success-soft-foreground";
}

export function AccountAvatar({ account, selected }: { account: Account; selected: boolean }) {
  return (
    <div
      className={
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold shadow-sm " +
        avatarTone(account) +
        (selected ? " ring-2 ring-primary/40" : "")
      }
    >
      {initialsOf(account.name) || "—"}
    </div>
  );
}

export function AccountBalance({
  account,
  formatAmount,
}: {
  account: Account;
  formatAmount: (value: number) => string;
}) {
  const amount = Number(account.balance);
  if (amount === 0) {
    return <span className="shrink-0 whitespace-nowrap text-end text-xs text-muted-foreground">{formatAmount(0)}</span>;
  }
  const isCr = account.balanceSide?.toLowerCase() === "cr";
  return (
    <span
      className={
        "shrink-0 whitespace-nowrap text-end font-mono text-xs tabular-nums " +
        (isCr ? "text-destructive-soft-foreground" : "text-success-soft-foreground")
      }
    >
      {formatAmount(Math.abs(amount))} <span className="font-sans font-medium">{account.balanceSide ?? ""}</span>
    </span>
  );
}

function MoveToGroupMenu({
  account,
  groups,
  onMove,
}: {
  account: Account;
  groups: GlobalLedgerGroup[];
  onMove: MoveAccount;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <FolderInput className="h-4 w-4" aria-hidden="true" />
        {t("agents.moveGroup")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={account.groupId ?? ""}
          onValueChange={(value) => {
            void onMove(account.id, value || null).catch(() => undefined);
          }}
        >
          <DropdownMenuRadioItem value="">{t("agents.ungrouped")}</DropdownMenuRadioItem>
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

export function AccountActionsMenu({
  account,
  groups,
  busy,
  onMove,
  onRemove,
}: {
  account: Account;
  groups: GlobalLedgerGroup[];
  busy: boolean;
  onMove: MoveAccount;
  onRemove: RemoveAccount;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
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
            aria-label={agentsText("agents.actionsForName", { name: account.name })}
            title={t("agents.accountActions")}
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
            {t("agents.removeGlobalLedger")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={t("agents.removeGlobalLedger")}
        description={t("agents.removesAccountShared")}
        confirmText={t("agents.remove")}
        onConfirm={() => onRemove(account.id)}
      >
        <p className="text-sm font-medium">
          {account.name} — {account.sourceCompanyName}
        </p>
      </ConfirmDialog>
    </>
  );
}

export function ExpandAllButtons({
  sections,
  isExpanded,
  setAll,
}: {
  sections: LedgerSection[];
  isExpanded: (id: string) => boolean;
  setAll: (expanded: boolean) => void;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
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
        {t("agents.showAll")}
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
        {t("agents.hideAll")}
      </Button>
    </div>
  );
}

export function ShareLegacySelections({
  count,
  busy,
  onImport,
}: {
  count: number;
  busy: boolean;
  onImport: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(agentsCatalog);
  return (
    <ConfirmDialog
      title={t("agents.sharePreviousAccount")}
      description={t("agents.theseAccounts")}
      confirmText={t("agents.shareAccounts")}
      onConfirm={onImport}
      trigger={
        <Button size="sm" variant="outline" disabled={busy}>
          {tNode("agents.sharePrevious", { count })}
        </Button>
      }
    />
  );
}

function emptyCopy(zeroHidden: boolean, hasAnyAgents: boolean) {
  if (zeroHidden) {
    return { title: agentsText("agents.zeroBalanceAccountsHidden"), description: agentsText("agents.selectShow0To") };
  }
  if (hasAnyAgents)
    return { title: agentsText("agents.noResults"), description: agentsText("agents.tryADifferentSearch2") };
  return { title: agentsText("agents.noAccountsYet"), description: agentsText("agents.useAddAccountTo2") };
}

export function EmptyAccounts({ zeroHidden, hasAnyAgents }: { zeroHidden: boolean; hasAnyAgents: boolean }) {
  const copy = emptyCopy(zeroHidden, hasAnyAgents);
  return <EmptyState icon={Users} title={copy.title} description={copy.description} />;
}

export function SectionToggle({
  section,
  expanded,
  onToggle,
}: {
  section: LedgerSection;
  expanded: boolean;
  onToggle: () => void;
}) {
  const key = section.id || "ungrouped";
  return (
    <h3>
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2.5 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-expanded={expanded}
        aria-controls={"global-ledger-section-" + key}
        onClick={onToggle}
        data-testid={"global-ledger-toggle-group-" + key}
      >
        {expanded ? (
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
  );
}
