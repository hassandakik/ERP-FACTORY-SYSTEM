// Extracted from ./AccountTable.tsx
import { Fragment } from "react";
import { TableCell, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, FolderClosed, Pencil, Wallet } from "lucide-react";
import type { Account } from "./accountTypes";
import { FxAgentNativeBalance } from "./FxAgentNativeBalance";
import { cn } from "@/lib/utils";
import type { useAccountTableState } from "./useAccountTableState";
import { type AccountTableProps } from "./useAccountTableState";

export function renderAccountTableRowGroup(
  {
    childMap,
    layoutKey,
    setDragging,
    dragging,
    moveButtons,
    parents,
    fmtBalance,
  }: Pick<
    ReturnType<typeof useAccountTableState>,
    "childMap" | "layoutKey" | "setDragging" | "dragging" | "moveButtons" | "parents" | "fmtBalance"
  >,
  account: Account,
  searchActive: Exclude<AccountTableProps["searchActive"], undefined>,
  expandedParents: AccountTableProps["expandedParents"],
  arranging: Exclude<AccountTableProps["arranging"], undefined>,
  onMove: AccountTableProps["onMove"],
  toggleParent: AccountTableProps["toggleParent"],
  handleAccountChange: AccountTableProps["handleAccountChange"],
  onEdit: AccountTableProps["onEdit"],
  hideBalances: AccountTableProps["hideBalances"]
) {
  const kids = childMap.get(account.accountId) || [];
  const hasKids = kids.length > 0;
  const isExpanded = searchActive || expandedParents.has(account.id);
  const isGroup = account.subType === "Group" || hasKids;
  const balanceSide = account.balanceSide || (account.balance >= 0 ? "Dr" : "Cr");

  return (
    <Fragment key={account.id}>
      <TableRow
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
          if (key && target) onMove?.(key, target);
          setDragging(null);
        }}
        className="group/row cursor-pointer border-b border-border/60 bg-white transition-colors hover:bg-blue-50/70 dark:border-slate-700/50 dark:bg-[#101b30] dark:hover:bg-[#1a3354]"
        onClick={() => {
          if (hasKids) toggleParent(account.id);
          else handleAccountChange(account.id);
        }}
        data-testid={`row-account-${account.id}`}
      >
        <TableCell className={cn("py-2.5 pl-4", isGroup && "font-medium")}>
          <div className="flex items-center gap-2.5 min-w-0">
            {hasKids ? (
              <span className="text-muted-foreground shrink-0">
                {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </span>
            ) : (
              <span className="w-3.5 shrink-0" />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                isGroup
                  ? "bg-blue-500/10 text-blue-600 dark:text-blue-300"
                  : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              )}
            >
              {isGroup ? <FolderClosed className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
            </span>
            <span className="truncate text-sm max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal max-sm:line-clamp-2 max-sm:wrap-break-word">
              {account.name}
            </span>
            {account.accountId && !isGroup && (
              <span className="shrink-0 rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground max-sm:hidden dark:bg-blue-950/60">
                #{account.accountId}
              </span>
            )}
            {moveButtons(account, parents)}
            {onEdit && account.type === "ledger" && (
              <button
                className="opacity-0 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:p-2.5 transition-opacity ml-1 p-0.5 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(account);
                }}
                title="Edit account"
                data-testid={`button-edit-account-${account.accountId}`}
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </div>
        </TableCell>
        {!hideBalances && (
          <TableCell className="py-2.5 pr-5 text-right max-sm:w-28">
            {account.fxWallet ? (
              <FxAgentNativeBalance wallet={account.fxWallet} compact />
            ) : hasKids && account.type !== "displayGroup" ? (
              <span className="text-muted-foreground text-xs">
                {kids.length} {kids.length === 1 ? "account" : "accounts"}
              </span>
            ) : (
              <span
                className={cn(
                  "font-mono tabular-nums text-sm font-medium",
                  balanceSide === "Dr" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                )}
              >
                {fmtBalance(Math.abs(account.balance), account.type)}
                <span className="ml-1 text-[11px] opacity-60">{balanceSide}</span>
              </span>
            )}
          </TableCell>
        )}
      </TableRow>

      {hasKids &&
        isExpanded &&
        kids.map((child) => {
          const childSide = child.balanceSide || (child.balance >= 0 ? "Dr" : "Cr");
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
                if (key && target) onMove?.(key, target);
                setDragging(null);
              }}
              className="group/child cursor-pointer border-b border-border/50 bg-slate-50/40 transition-colors hover:bg-blue-50/70 dark:border-slate-700/50 dark:bg-[#0b1629] dark:hover:bg-[#1a3354]"
              onClick={() => handleAccountChange(child.id)}
              data-testid={`row-account-${child.id}`}
            >
              <TableCell className="py-2.5 pl-14">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate text-sm text-muted-foreground">{child.name}</span>
                  {child.accountId && (
                    <span className="shrink-0 rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground/80 dark:bg-blue-950/60">
                      #{child.accountId}
                    </span>
                  )}
                  {moveButtons(child, kids)}
                  {onEdit && child.type === "ledger" && (
                    <button
                      className="opacity-0 group-hover/child:opacity-100 transition-opacity p-0.5 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(child);
                      }}
                      title="Edit account"
                      data-testid={`button-edit-account-${child.accountId}`}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </TableCell>
              {!hideBalances && (
                <TableCell className="py-2.5 pr-5 text-right">
                  {child.fxWallet ? (
                    <FxAgentNativeBalance wallet={child.fxWallet} compact />
                  ) : (
                    <span
                      className={cn(
                        "font-mono tabular-nums text-sm",
                        childSide === "Dr"
                          ? "text-emerald-600/80 dark:text-emerald-400/80"
                          : "text-amber-600/80 dark:text-amber-400/80"
                      )}
                    >
                      {fmtBalance(Math.abs(child.balance), child.type)}
                      <span className="ml-1 text-[11px] opacity-60">{childSide}</span>
                    </span>
                  )}
                </TableCell>
              )}
            </TableRow>
          );
        })}
    </Fragment>
  );
}
