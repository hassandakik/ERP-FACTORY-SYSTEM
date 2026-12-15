// Row and footer pieces of the Combined Inventory group cards and item table.
import { Badge } from "@/components/ui/badge";
import { TableCell, TableFooter, TableRow } from "@/components/ui/table";
import { ChevronRight, FolderOpen } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { activationProps } from "@/lib/keyboardActivation";
import type { CombinedRow, StockGroupSummary } from "./CombinedInventoryTypes";

type Money = { costFieldsAllowed: boolean; formatAmount: (v: number) => string };

export function GroupCard({
  group: g,
  costFieldsAllowed,
  formatAmount,
  onSelectGroup,
}: Money & { group: StockGroupSummary; onSelectGroup: (id: number | null) => void }) {
  return (
    <div
      className="bg-card border rounded-xl p-4 flex items-center gap-4 cursor-pointer hover-elevate"
      {...activationProps(() => onSelectGroup(g.stockGroupId))}
      data-testid={`row-group-${g.stockGroupId ?? "null"}`}
    >
      {/* Icon */}
      <div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
        <FolderOpen className="h-5 w-5 text-primary" />
      </div>

      {/* Name + item count */}
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm">{g.stockGroupName}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {g.itemCount} item{g.itemCount !== 1 ? "s" : ""}
        </p>
      </div>

      {/* Stats */}
      <div className="hidden sm:flex items-center gap-6 shrink-0">
        <div className="text-end">
          <p className="text-xs text-muted-foreground">OTW</p>
          {g.otwQty > 0 ? (
            <p className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400">
              {formatNumber(g.otwQty, 0)}
            </p>
          ) : (
            <p className="text-sm font-mono text-muted-foreground">—</p>
          )}
        </div>
        <div className="text-end">
          <p className="text-xs text-muted-foreground">In-Hand</p>
          <p className="text-sm font-mono">{formatNumber(g.inHandQty, 0)}</p>
        </div>
        <div className="text-end">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="text-sm font-mono font-semibold">{formatNumber(g.totalQty, 0)}</p>
        </div>
        {costFieldsAllowed && (
          <div className="text-end hidden md:block">
            <p className="text-xs text-muted-foreground">Value</p>
            <p className="text-sm font-mono">{g.combinedValue > 0 ? formatAmount(g.combinedValue) : "—"}</p>
          </div>
        )}
      </div>

      {/* Mobile: show total qty only */}
      <div className="sm:hidden text-end shrink-0">
        <p className="text-xs text-muted-foreground">Total</p>
        <p className="text-sm font-mono font-semibold">{formatNumber(g.totalQty, 0)}</p>
        <p className="text-[11px] font-mono text-muted-foreground" dir="ltr">
          {g.otwQty > 0 ? `OTW ${formatNumber(g.otwQty, 0)} · ` : ""}In-hand {formatNumber(g.inHandQty, 0)}
        </p>
      </div>

      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
    </div>
  );
}

/** Totals over every group the search shows; column rules do not change them. */
export function GroupsTotalsFooter({
  groups,
  costFieldsAllowed,
  formatAmount,
}: Money & { groups: StockGroupSummary[] }) {
  return (
    <div className="bg-muted/40 rounded-xl px-4 py-3 flex items-center gap-4">
      <div className="flex-1">
        <span className="text-sm font-semibold">
          Total ({groups.length} group{groups.length !== 1 ? "s" : ""})
        </span>
      </div>
      <div className="hidden sm:flex items-center gap-6 shrink-0">
        <div className="text-end w-16">
          <p className="text-xs text-muted-foreground">OTW</p>
          <p className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400" data-testid="total-otw-qty">
            {formatNumber(
              groups.reduce((s, g) => s + g.otwQty, 0),
              0
            )}
          </p>
        </div>
        <div className="text-end w-20">
          <p className="text-xs text-muted-foreground">In-Hand</p>
          <p className="text-sm font-mono font-semibold" data-testid="total-inhand-qty">
            {formatNumber(
              groups.reduce((s, g) => s + g.inHandQty, 0),
              0
            )}
          </p>
        </div>
        <div className="text-end w-20">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="text-sm font-mono font-semibold" data-testid="total-combined-qty">
            {formatNumber(
              groups.reduce((s, g) => s + g.totalQty, 0),
              0
            )}
          </p>
        </div>
        {costFieldsAllowed && (
          <div className="text-end hidden md:block w-28">
            <p className="text-xs text-muted-foreground">Value</p>
            <p className="text-sm font-mono font-semibold" data-testid="total-combined-value">
              {formatAmount(groups.reduce((s, g) => s + g.combinedValue, 0))}
            </p>
          </div>
        )}
      </div>
      <div className="w-4 shrink-0" />
    </div>
  );
}

export function ItemDesktopRow({ row, costFieldsAllowed, formatAmount }: Money & { row: CombinedRow }) {
  return (
    <TableRow data-testid={`row-combined-${row.stockItemId ?? row.stockItemName}`}>
      <TableCell className="font-medium">
        {row.stockItemName}
        {row.stockGroupName && (
          <span className="ms-2">
            <Badge variant="outline" className="text-xs font-normal">
              {row.stockGroupName}
            </Badge>
          </span>
        )}
      </TableCell>
      <TableCell className="text-end font-mono">
        {row.otwQty > 0 ? (
          <span className="text-blue-600 dark:text-blue-400 font-semibold">{formatNumber(row.otwQty, 0)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-end font-mono">
        {row.inHandQty > 0 ? formatNumber(row.inHandQty, 0) : <span className="text-muted-foreground">—</span>}
      </TableCell>
      <TableCell className="text-end font-mono font-semibold">{formatNumber(row.totalQty, 0)}</TableCell>
      {costFieldsAllowed && (
        <>
          <TableCell className="text-end font-mono text-muted-foreground">
            {row.avgRate > 0 ? formatAmount(row.avgRate) : <span>—</span>}
          </TableCell>
          <TableCell className="text-end font-mono">
            {row.combinedValue > 0 ? formatAmount(row.combinedValue) : <span className="text-muted-foreground">—</span>}
          </TableCell>
        </>
      )}
    </TableRow>
  );
}

export function ItemMobileCard({ row, costFieldsAllowed, formatAmount }: Money & { row: CombinedRow }) {
  return (
    <div className="bg-card border rounded-xl p-4" data-testid={`row-combined-${row.stockItemId ?? row.stockItemName}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm">{row.stockItemName}</p>
          {row.stockGroupName && <p className="text-xs text-muted-foreground mt-0.5">{row.stockGroupName}</p>}
        </div>
        {costFieldsAllowed && (
          <p className="text-sm font-mono font-semibold shrink-0">
            {row.combinedValue > 0 ? formatAmount(row.combinedValue) : "—"}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
        {row.otwQty > 0 && (
          <div>
            <span className="text-muted-foreground">OTW </span>
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
              {formatNumber(row.otwQty, 0)}
            </span>
          </div>
        )}
        {row.inHandQty > 0 && (
          <div>
            <span className="text-muted-foreground">In-Hand </span>
            <span className="font-mono">{formatNumber(row.inHandQty, 0)}</span>
          </div>
        )}
        <div>
          <span className="text-muted-foreground">Total </span>
          <span className="font-mono font-semibold">{formatNumber(row.totalQty, 0)}</span>
        </div>
        {costFieldsAllowed && row.avgRate > 0 && (
          <div>
            <span className="text-muted-foreground">Avg </span>
            <span className="font-mono">{formatAmount(row.avgRate)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

type ItemTotals = { otwQty: number; inHandQty: number; totalQty: number; combinedValue: number };

/** Totals over every item the search/group shows; column rules do not change them. */
export function ItemsDesktopFooter({
  count,
  totals,
  costFieldsAllowed,
  formatAmount,
}: Money & { count: number; totals: ItemTotals }) {
  return (
    <TableFooter className="bg-muted/40">
      <TableRow className="font-semibold">
        <TableCell>
          Total ({count} item{count !== 1 ? "s" : ""})
        </TableCell>
        <TableCell className="text-end font-mono text-blue-600 dark:text-blue-400">
          {formatNumber(totals.otwQty, 0)}
        </TableCell>
        <TableCell className="text-end font-mono">{formatNumber(totals.inHandQty, 0)}</TableCell>
        <TableCell className="text-end font-mono">{formatNumber(totals.totalQty, 0)}</TableCell>
        {costFieldsAllowed && (
          <>
            <TableCell className="text-end font-mono"></TableCell>
            <TableCell className="text-end font-mono">{formatAmount(totals.combinedValue)}</TableCell>
          </>
        )}
      </TableRow>
    </TableFooter>
  );
}

export function ItemsMobileTotal({
  count,
  totals,
  costFieldsAllowed,
  formatAmount,
}: Money & { count: number; totals: ItemTotals }) {
  return (
    <div className="bg-muted/40 rounded-xl px-4 py-3 flex justify-between items-center">
      <span className="text-sm font-semibold">Total ({count} items)</span>
      <div className="text-end">
        {costFieldsAllowed && <p className="text-sm font-mono font-semibold">{formatAmount(totals.combinedValue)}</p>}
        <p className="text-xs text-muted-foreground font-mono">{formatNumber(totals.totalQty, 0)} units</p>
      </div>
    </div>
  );
}
