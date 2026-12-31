// Extracted from ./AccountTable.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, FolderClosed, Pencil, Wallet } from "lucide-react";
import type { Account } from "./accountTypes";
import { FxAgentNativeBalance } from "./FxAgentNativeBalance";
import { cn } from "@/lib/utils";
import {
  AccountNumberCell as NumberCell,
  AccountOpenCell as OpenCell,
  AccountSideCell as SideCell,
} from "./AccountRowCells";
import { accountSide } from "./accountSide";
import type { useAccountTableState } from "./useAccountTableState";
import type { AccountOrderControls, AccountTableProps } from "./useAccountTableState";
import { accountsText, AccountsMessage } from "@/i18n/catalog/accounts";

type RowActions = Pick<
  ReturnType<typeof useAccountTableState>,
  "childMap" | "layoutKey" | "setDragging" | "dragging" | "moveButtons" | "fmtBalance"
> &
  Pick<AccountTableProps, "toggleParent" | "handleAccountChange" | "onEdit" | "hideBalances"> & {
    arranging: boolean;
    onMove: AccountOrderControls["move"];
  };

// 32px on touch (p-2.5 around the 12px icon) instead of the global 44px button floor:
// the whole row is already the tap target, and 44px squeezed the account name.
const editAccountButtonProps = (account: Account) => ({
  title: accountsText("accounts.editAccount"),
  "aria-label": accountsText("accounts.edit", { name: account.name }),
  "data-compact-control": "true",
  "data-testid": `button-edit-account-${account.accountId}`,
});

export function renderAccountTableParent(
  account: Account,
  isExpanded: boolean,
  {
    childMap,
    layoutKey,
    setDragging,
    dragging,
    moveButtons,
    fmtBalance,
    toggleParent,
    handleAccountChange,
    onEdit,
    onMove,
    hideBalances,
    arranging,
  }: RowActions
) {
  const kids = childMap.get(account.accountId) || [];
  const hasKids = kids.length > 0;
  const isGroup = account.subType === "Group" || hasKids;
  const balanceSide = accountSide(account);
  const renderChevronRight = () => (
    <div className="flex items-center gap-2.5 min-w-0 max-sm:gap-1.5">
      {hasKids ? (
        <span className="text-muted-foreground shrink-0">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          )}
        </span>
      ) : (
        <span className="w-3.5 shrink-0" />
      )}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg max-sm:h-6 max-sm:w-6",
          isGroup ? "bg-blue-500/10 text-blue-600 dark:text-blue-300" : "bg-success-soft text-success-soft-foreground"
        )}
      >
        {isGroup ? <FolderClosed className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
      </span>
      <span className="truncate text-sm max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal max-sm:line-clamp-2 max-sm:wrap-break-word">
        {account.name}
      </span>
      {moveButtons(account)}
      {onEdit && account.type === "ledger" && (
        <button
          className="opacity-0 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:p-2.5 transition-opacity ms-1 max-sm:ms-0 p-0.5 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(account);
          }}
          {...editAccountButtonProps(account)}
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
    </div>
  );
  return (
    <TableRow
      key={account.id}
      draggable={arranging && !!layoutKey(account)}
      onDragStart={(e) => {
        const key = layoutKey(account);
        if (key) {
          setDragging(key);
          e.dataTransfer.setData("text/plain", key);
        }
      }}
      onDragEnd={() => setDragging(null)}
      onDragOver={(e) => {
        if (arranging) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!arranging) return;
        e.preventDefault();
        const key = dragging || e.dataTransfer.getData("text/plain");
        const target = layoutKey(account);
        if (key && target) onMove(key, target);
        setDragging(null);
      }}
      className="group/row cursor-pointer border-b border-border/60 transition-colors hover:bg-muted/40"
      onClick={() => {
        if (hasKids) toggleParent(account.id);
        else handleAccountChange(account.id);
      }}
      data-testid={`row-account-${account.id}`}
    >
      <TableCell className={cn("py-2.5 ps-4 max-sm:ps-2", isGroup && "font-medium")}>{renderChevronRight()}</TableCell>
      <NumberCell number={isGroup ? null : account.accountId} />
      {!hideBalances && <SideCell side={isGroup && account.type !== "displayGroup" ? null : balanceSide} />}
      {!hideBalances && (
        <TableCell className="py-2.5 pe-5 text-end whitespace-nowrap max-sm:w-32 max-sm:pe-3">
          {getAccountFxWallet(account, hasKids, kids, balanceSide, fmtBalance)}
        </TableCell>
      )}
      <OpenCell show={!hasKids} />
    </TableRow>
  );
}

export function renderAccountTableChild(
  child: Account,
  {
    layoutKey,
    setDragging,
    dragging,
    moveButtons,
    fmtBalance,
    handleAccountChange,
    onEdit,
    onMove,
    hideBalances,
    arranging,
  }: RowActions
) {
  const childSide = accountSide(child);
  return (
    <TableRow
      key={child.id}
      draggable={arranging && !!layoutKey(child)}
      onDragStart={(e) => {
        const key = layoutKey(child);
        if (key) {
          setDragging(key);
          e.dataTransfer.setData("text/plain", key);
        }
        e.stopPropagation();
      }}
      onDragEnd={() => setDragging(null)}
      onDragOver={(e) => {
        if (arranging) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!arranging) return;
        e.preventDefault();
        e.stopPropagation();
        const key = dragging || e.dataTransfer.getData("text/plain");
        const target = layoutKey(child);
        if (key && target) onMove(key, target);
        setDragging(null);
      }}
      className="group/child cursor-pointer border-b border-border/50 bg-slate-50/40 transition-colors hover:bg-blue-50/70 dark:border-slate-700/50 dark:bg-card dark:hover:bg-card"
      onClick={() => handleAccountChange(child.id)}
      data-testid={`row-account-${child.id}`}
    >
      <TableCell className="py-2.5 ps-14">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300"
          >
            <Wallet className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-sm text-muted-foreground">{child.name}</span>
          {moveButtons(child)}
          {onEdit && child.type === "ledger" && (
            <button
              className="opacity-0 group-hover/child:opacity-100 transition-opacity p-0.5 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(child);
              }}
              title={accountsText("accounts.editAccount")}
              data-testid={`button-edit-account-${child.accountId}`}
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
        </div>
      </TableCell>
      <NumberCell number={child.accountId} />
      {!hideBalances && <SideCell side={childSide} />}
      {!hideBalances && (
        <TableCell className="py-2.5 pe-5 text-end whitespace-nowrap max-sm:pe-3">
          {child.fxWallet ? (
            <FxAgentNativeBalance wallet={child.fxWallet} />
          ) : (
            <span
              className={cn(
                "tabular-nums text-sm font-semibold",
                childSide === "Dr" ? "text-success-soft-foreground" : "text-warning-soft-foreground"
              )}
            >
              {fmtBalance(Math.abs(child.balance), child.type)}
              <span className="ms-1 text-[11px] opacity-60 sm:hidden">{childSide}</span>
            </span>
          )}
        </TableCell>
      )}
      <OpenCell show />
    </TableRow>
  );
}

function getAccountFxWallet(
  account: Account,
  hasKids: boolean,
  kids: Account[],
  balanceSide: string,
  fmtBalance: (amount: number, type: string) => string
) {
  return account.fxWallet ? (
    <FxAgentNativeBalance wallet={account.fxWallet} />
  ) : hasKids && account.type !== "displayGroup" ? (
    <span className="text-muted-foreground text-xs">
      {kids.length}{" "}
      {kids.length === 1 ? (
        <AccountsMessage k="accounts.accountLabel" />
      ) : (
        <AccountsMessage k="accounts.accountsText" />
      )}
    </span>
  ) : (
    <span
      className={cn(
        "tabular-nums text-sm font-semibold",
        balanceSide === "Dr" ? "text-success-soft-foreground" : "text-warning-soft-foreground"
      )}
    >
      {fmtBalance(Math.abs(account.balance), account.type)}
      <span className="ms-1 text-[11px] opacity-60 sm:hidden">{balanceSide}</span>
    </span>
  );
}
