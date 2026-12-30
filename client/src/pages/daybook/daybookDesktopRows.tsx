import { isAngolaTrade, TradeBadges, tradeDescription } from "./AngolaTrade";
import {
  canModifyVoucher,
  renderVoucherAmount,
  voucherDescription,
  canExpandVoucher,
  classifyPendingSync,
} from "./daybookVoucherCells";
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
import { daybookText, DaybookMessage } from "@/i18n/catalog/daybook";

/** A row button's click that must not also select or expand the row. */
const stopThen = (action: () => void) => (event: React.MouseEvent) => {
  event.stopPropagation();
  action();
};

function toggleHiddenRow(setHiddenRowIds: DaybookTableProps["setHiddenRowIds"], id: string, hidden: boolean) {
  setHiddenRowIds((prev) => {
    const next = new Set(prev);
    if (hidden) next.delete(id);
    else next.add(id);
    return next;
  });
}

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
  desktopRows: DaybookTableProps["visibleRows"];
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
      const { isDvPendingSync, dvid } = classifyPendingSync(voucher);
      const isDvHidden = hiddenRowIds.has(dvid);
      const isExpanded = expandedVoucherId === voucher.id;
      const isLockedType = voucher.voucherType === "Sales" || voucher.voucherType === "Purchase";
      const voucherLocked = isVoucherMutationBlocked(voucher);
      const lockLabel = voucherLockLabel(voucher);
      const renderButton = () =>
        isDvPendingSync ? (
          <span className="text-xs text-warning-soft-foreground italic">
            <DaybookMessage k="daybook.pendingSync" />
          </span>
        ) : (
          <div className="flex items-center justify-end gap-1 opacity-70 hover:opacity-100 group-hover:opacity-100 focus-within:opacity-100 touch:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-150">
            <ViewDetailButton handleView={handleView} voucher={voucher} />
            {voucherLocked ? (
              <Button variant="ghost" size="icon" disabled title={daybookText("daybook.cannotBeEdited", { lockLabel })}>
                <Lock className="w-4 h-4 text-muted-foreground" />
              </Button>
            ) : (
              renderVoucherAction(isLockedType, handleEdit, voucher, canEdit)
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={stopThen(() => {
                toggleHiddenRow(setHiddenRowIds, dvid, isDvHidden);
                if (!isDvHidden && selectedRowId === dvid) setSelectedRowId(null);
              })}
              data-testid={isDvHidden ? `button-unhide-${voucher.id}` : `button-hide-${voucher.id}`}
              title={isDvHidden ? daybookText("daybook.unhideRow") : daybookText("daybook.hideRow")}
            >
              {isDvHidden ? (
                <Eye className="w-4 h-4 text-muted-foreground" />
              ) : (
                <EyeOff className="w-4 h-4 text-muted-foreground" />
              )}
            </Button>
            {canModifyVoucher(voucher, canEdit, canDelete, voucherLocked, linkedVoucherIds) && (
              <Button
                variant="ghost"
                size="icon"
                onClick={stopThen(() => handleDelete(voucher))}
                data-testid={`button-delete-${voucher.id}`}
                title={daybookText("daybook.deleteVoucher2")}
              >
                <Trash2 className="w-4 h-4 text-destructive" />
              </Button>
            )}
          </div>
        );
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
            canExpandVoucher(isDvPendingSync, isExpanded, selectedRowId, dvid)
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
          <TableCell className="font-medium sticky start-0 bg-inherit z-10">
            <div className="flex flex-col">
              <span>{formatDisplayDate(parseISO(voucher.voucherDate))}</span>
              <span className="text-xs text-muted-foreground">{formatDisplayTime(voucher.createdAt)}</span>
            </div>
          </TableCell>
          <TableCell>
            <div className="flex items-center gap-2">
              {isAngolaTrade(voucher) ? <TradeBadges /> : (<Badge {...getVoucherTypeBadge(voucher.voucherType)} data-testid={`badge-type-${voucher.id}`}>
                {voucher.voucherType}
              </Badge>)}
              {isDvPendingSync && (
                <Badge variant="warning" className="text-xs">
                  <DaybookMessage k="daybook.pendingSync" />
                </Badge>
              )}
              {voucher.optional && (
                <Badge variant="outline" data-testid={`badge-optional-${voucher.id}`} className="text-xs">
                  <DaybookMessage k="daybook.optional" />
                </Badge>
              )}
              {isDvHidden && (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  <DaybookMessage k="daybook.hidden" />
                </Badge>
              )}
            </div>
          </TableCell>
          <TableCell className="max-w-md">
            <div className="flex items-center gap-1">
              <ChevronRight
                className={cn("w-3 h-3 text-muted-foreground shrink-0 transition-transform", isExpanded && "rotate-90")}
              />
              <span className="truncate">{isAngolaTrade(voucher) ? tradeDescription : voucherDescription(voucher, accountNameCache)}</span>
            </div>
          </TableCell>
          {renderVoucherAmount(hideAmounts, voucher, formatAmount)}
          <TableCell className="text-end">{renderButton()}</TableCell>
        </TableRow>
      );
      appendDaybookExpandedEntries({
        isExpanded,
        tableRows,
        dvid,
        hideAmounts,
        expandedLoading,
        expandedEntries,
        formatTransactionAmount,
        formatAmount,
      });
    }
  }
  return appendDaybookBottomSpacer({ tableRows }, daybookDesktopWindow, hideAmounts);
}

function ViewDetailButton({ handleView, voucher }: { handleView: (v: Voucher) => void; voucher: Voucher }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={stopThen(() => handleView(voucher))}
      data-testid={`button-view-${voucher.id}`}
      title={daybookText("daybook.viewDetail")}
    >
      <Eye className="w-4 h-4" />
    </Button>
  );
}

function renderVoucherAction(
  isLockedType: boolean,
  handleEdit: (v: Voucher) => void,
  voucher: Voucher,
  canEdit: (v: Voucher) => boolean
) {
  return isLockedType ? (
    <Button
      variant="ghost"
      size="icon"
      onClick={stopThen(() => handleEdit(voucher))}
      data-testid={`button-edit-${voucher.id}`}
      title={daybookText("daybook.editIn", {
        value: voucher.voucherType === "Sales" ? daybookText("daybook.sales") : daybookText("daybook.containers"),
      })}
    >
      <Lock className="w-4 h-4 text-muted-foreground" />
    </Button>
  ) : canEdit(voucher) ? (
    <Button
      variant="ghost"
      size="icon"
      onClick={stopThen(() => handleEdit(voucher))}
      data-testid={`button-edit-${voucher.id}`}
      title={daybookText("daybook.editVoucher")}
    >
      <Pencil className="w-4 h-4" />
    </Button>
  ) : null;
}
