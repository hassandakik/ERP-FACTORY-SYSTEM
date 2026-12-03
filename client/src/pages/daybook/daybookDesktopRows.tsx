// Extracted from ./DaybookTable.tsx: desktop table rows for the detailed Daybook view.
import { ChevronRight, Eye, Lock, Pencil, EyeOff, Trash2 } from "lucide-react";
import { parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";
import { cn } from "@/lib/utils";
import { isVoucherMutationBlocked, voucherLockLabel } from "@/lib/migratedVoucherGuard";
import { Voucher } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import { appendDaybookDateSeparator } from "./appendDaybookDateSeparator";
import { appendDaybookOffloadRow } from "./appendDaybookOffloadRow";
import { appendDaybookExpandedEntries } from "./appendDaybookExpandedEntries";
import { createDaybookTableRows } from "./createDaybookTableRows";
import { appendDaybookBottomSpacer } from "./appendDaybookBottomSpacer";

export function buildDaybookDesktopRows({
  daybookDesktopWindow,
  hideAmounts,
  desktopRows,
  offloadAlphabetical,
  visibleRows,
  formatDisplayDate,
  formatAmount,
  selectedRowId,
  setSelectedRowId,
  navigate,
  hiddenRowIds,
  expandedVoucherId,
  showHidden,
  setExpandedVoucherId,
  formatDisplayTime,
  accountNameCache,
  handleView,
  handleEdit,
  canEdit,
  setHiddenRowIds,
  canDelete,
  linkedVoucherIds,
  handleDelete,
  expandedLoading,
  expandedEntries,
  formatTransactionAmount,
}: {
  daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
  hideAmounts: DaybookTableProps["hideAmounts"];
  desktopRows: DaybookTableProps["displayedRows"];
  offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
  visibleRows: DaybookTableProps["visibleRows"];
  formatDisplayDate: DaybookTableProps["formatDisplayDate"];
  formatAmount: DaybookTableProps["formatAmount"];
  selectedRowId: DaybookTableProps["selectedRowId"];
  setSelectedRowId: DaybookTableProps["setSelectedRowId"];
  navigate: DaybookTableProps["navigate"];
  hiddenRowIds: DaybookTableProps["hiddenRowIds"];
  expandedVoucherId: DaybookTableProps["expandedVoucherId"];
  showHidden: DaybookTableProps["showHidden"];
  setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
  formatDisplayTime: DaybookTableProps["formatDisplayTime"];
  accountNameCache: DaybookTableProps["accountNameCache"];
  handleView: DaybookTableProps["handleView"];
  handleEdit: DaybookTableProps["handleEdit"];
  canEdit: (v: Voucher) => boolean;
  setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
  canDelete: () => boolean;
  linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
  handleDelete: DaybookTableProps["handleDelete"];
  expandedLoading: DaybookTableProps["expandedLoading"];
  expandedEntries: DaybookTableProps["expandedEntries"];
  formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
}) {
  /* ── Detailed view ── */

  const tableRowsResult = createDaybookTableRows(daybookDesktopWindow, hideAmounts);
  const { tableRows } = tableRowsResult;
  let lastDate = "";
  for (const row of desktopRows) {
    const separatorResult = appendDaybookDateSeparator(
      row,
      offloadAlphabetical,
      lastDate,
      visibleRows,
      tableRows,
      hideAmounts,
      formatDisplayDate,
      formatAmount
    );
    lastDate = separatorResult.lastDate;

    if (row._type === "offload") {
      appendDaybookOffloadRow(
        row,
        tableRows,
        selectedRowId,
        setSelectedRowId,
        formatDisplayDate,
        hideAmounts,
        formatAmount,
        navigate
      );
    } else {
      const voucher = row.data as Voucher;
      const isDvPendingSync = voucher.id < 0 && !voucher.retailTransferId && !voucher.retailPurchaseId;
      const dvid = `voucher-${voucher.id}`;
      const isDvHidden = hiddenRowIds.has(dvid);
      const isExpanded = expandedVoucherId === voucher.id;
      const isLockedType = voucher.voucherType === "Sales" || voucher.voucherType === "Purchase";
      const voucherLocked = isVoucherMutationBlocked(voucher);
      const lockLabel = voucherLockLabel(voucher);
      tableRows.push(
        <TableRow
          key={dvid}
          data-row-id={dvid}
          data-testid={`row-voucher-${voucher.id}`}
          className={cn(
            "group",
            !isDvPendingSync && "cursor-pointer",
            isDvPendingSync && "opacity-75",
            selectedRowId === dvid && "bg-accent/30",
            isDvHidden && showHidden && "opacity-50",
            isExpanded && "bg-accent/20",
            !isDvPendingSync && !isExpanded && selectedRowId !== dvid && "hover:bg-muted/40"
          )}
          onClick={() => {
            if (isDvPendingSync) return;
            if (
              voucher.retailTransferId ||
              voucher.retailPurchaseId ||
              /^RETAIL-SUP-[1-9]\d*$/.test(voucher.voucherNumber)
            )
              return handleView(voucher);
            setSelectedRowId(dvid);
            setExpandedVoucherId(isExpanded ? null : voucher.id);
          }}
        >
          <TableCell className="font-medium sticky left-0 bg-inherit z-10">
            <div className="flex flex-col">
              <span>{formatDisplayDate(parseISO(voucher.voucherDate))}</span>
              <span className="text-xs text-muted-foreground">{formatDisplayTime(voucher.createdAt)}</span>
            </div>
          </TableCell>
          <TableCell>
            <div className="flex items-center gap-2">
              <Badge {...getVoucherTypeBadge(voucher.voucherType)} data-testid={`badge-type-${voucher.id}`}>
                {voucher.voucherType}
              </Badge>
              {isDvPendingSync && (
                <Badge variant="outline" className="text-xs text-amber-600 dark:text-amber-400 border-amber-400">
                  Pending sync
                </Badge>
              )}
              {voucher.optional && (
                <Badge variant="outline" data-testid={`badge-optional-${voucher.id}`} className="text-xs">
                  Optional
                </Badge>
              )}
              {isDvHidden && (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  Hidden
                </Badge>
              )}
            </div>
          </TableCell>
          <TableCell className="max-w-md">
            <div className="flex items-center gap-1">
              <ChevronRight
                className={cn("w-3 h-3 text-muted-foreground shrink-0 transition-transform", isExpanded && "rotate-90")}
              />
              <span className="truncate">
                {voucher.description ||
                  (voucher.voucherType === "Payment" ||
                  voucher.voucherType === "Receipt" ||
                  voucher.voucherType === "Journal"
                    ? `${voucher.voucherType}${accountNameCache[voucher.id] ? ` (${accountNameCache[voucher.id]})` : ""}`
                    : "-")}
              </span>
            </div>
          </TableCell>
          {!hideAmounts && (
            <TableCell className="text-right font-mono font-medium">
              {voucher.retailTransferId ? "—" : formatAmount(voucher.totalAmount)}
            </TableCell>
          )}
          <TableCell className="text-right">
            {isDvPendingSync ? (
              <span className="text-xs text-amber-600 dark:text-amber-400 italic">Pending sync</span>
            ) : (
              <div className="flex items-center justify-end gap-1 opacity-70 hover:opacity-100 group-hover:opacity-100 focus-within:opacity-100 touch:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-150">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleView(voucher);
                  }}
                  data-testid={`button-view-${voucher.id}`}
                  title="View detail"
                >
                  <Eye className="w-4 h-4" />
                </Button>
                {voucherLocked ? (
                  <Button variant="ghost" size="icon" disabled title={`${lockLabel} — cannot be edited`}>
                    <Lock className="w-4 h-4 text-muted-foreground" />
                  </Button>
                ) : isLockedType ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEdit(voucher);
                    }}
                    data-testid={`button-edit-${voucher.id}`}
                    title={`Edit in ${voucher.voucherType === "Sales" ? "Sales" : "Containers"}`}
                  >
                    <Lock className="w-4 h-4 text-muted-foreground" />
                  </Button>
                ) : canEdit(voucher) ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEdit(voucher);
                    }}
                    data-testid={`button-edit-${voucher.id}`}
                    title="Edit voucher"
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isDvHidden) {
                      setHiddenRowIds((prev) => {
                        const next = new Set(prev);
                        next.delete(dvid);
                        return next;
                      });
                    } else {
                      setHiddenRowIds((prev) => {
                        const next = new Set(prev);
                        next.add(dvid);
                        return next;
                      });
                      if (selectedRowId === dvid) setSelectedRowId(null);
                    }
                  }}
                  data-testid={isDvHidden ? `button-unhide-${voucher.id}` : `button-hide-${voucher.id}`}
                  title={isDvHidden ? "Unhide row" : "Hide row"}
                >
                  {isDvHidden ? (
                    <Eye className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-muted-foreground" />
                  )}
                </Button>
                {!voucher.retailPurchaseId &&
                  (voucher.retailTransferId
                    ? canEdit(voucher) && voucher.retailTransferStatus === "received"
                    : canDelete() && (!voucherLocked || linkedVoucherIds.has(voucher.id))) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(voucher);
                      }}
                      data-testid={`button-delete-${voucher.id}`}
                      title="Delete voucher"
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  )}
              </div>
            )}
          </TableCell>
        </TableRow>
      );
      appendDaybookExpandedEntries(
        isExpanded,
        tableRows,
        dvid,
        hideAmounts,
        expandedLoading,
        expandedEntries,
        formatTransactionAmount,
        formatAmount
      );
    }
  }

  return appendDaybookBottomSpacer({ tableRows }, daybookDesktopWindow, hideAmounts);
}
