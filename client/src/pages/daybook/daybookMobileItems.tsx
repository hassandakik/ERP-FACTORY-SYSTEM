import { isAngolaTrade, TradeBadges, tradeDescription } from "./AngolaTrade";
import { canModifyVoucher, classifyPendingSync } from "./daybookVoucherCells";
import {
  mobileVoucherDescription,
  MobileIconButton,
  renderLockedActions,
  renderVoucherAmount,
  voucherRowClass,
  renderOffloadRow,
} from "./daybookMobileRows";

// Extracted from ./DaybookTable.tsx: mobile card items for the detailed Daybook view.
import { Eye, Lock, Trash2 } from "lucide-react";
import { parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";

import { isVoucherMutationBlocked, voucherLockLabel } from "@/lib/migratedVoucherGuard";
import { Voucher } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import { activationProps } from "@/lib/keyboardActivation";
import { daybookText, DaybookMessage } from "@/i18n/catalog/daybook";

export function buildDaybookMobileItems({
  daybookMobileWindow,
  mobileRows,
  offloadAlphabetical,
  visibleRows,
  formatDisplayDate,
  hideAmounts,
  formatAmount,
  navigate,
  hiddenRowIds,
  accountNameCache,
  showHidden,
  handleView,
  handleEdit,
  canEdit,
  canDelete,
  linkedVoucherIds,
  handleDelete,
}: {
  daybookMobileWindow: ReturnType<typeof useBoundedTableRows>;
  mobileRows: DaybookTableProps["visibleRows"];
  offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
  visibleRows: DaybookTableProps["visibleRows"];
  formatDisplayDate: DaybookTableProps["formatDisplayDate"];
  hideAmounts: DaybookTableProps["hideAmounts"];
  formatAmount: DaybookTableProps["formatAmount"];
  navigate: DaybookTableProps["navigate"];
  hiddenRowIds: DaybookTableProps["hiddenRowIds"];
  accountNameCache: DaybookTableProps["accountNameCache"];
  showHidden: DaybookTableProps["showHidden"];
  handleView: DaybookTableProps["handleView"];
  handleEdit: DaybookTableProps["handleEdit"];
  canEdit: (v: Voucher) => boolean;
  canDelete: () => boolean;
  linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
  handleDelete: DaybookTableProps["handleDelete"];
}) {
  // ── Build mobile card items ───────────────────────────────────────────────
  const mobileItems: React.JSX.Element[] = [];
  if (daybookMobileWindow.topSpacerHeight > 0) {
    mobileItems.push(
      <div
        key="daybook-mobile-spacer-top"
        aria-hidden="true"
        data-testid="daybook-mobile-spacer-top"
        style={{ height: daybookMobileWindow.topSpacerHeight }}
      />
    );
  }
  let mobileLastDate = "";
  for (const row of mobileRows) {
    const rowDate = row._type === "voucher" ? row.data.voucherDate : row.data.offloadedAt.slice(0, 10);

    if (!offloadAlphabetical && rowDate !== mobileLastDate) {
      const dayRows = visibleRows.filter((r) => {
        const d = r._type === "voucher" ? r.data.voucherDate : r.data.offloadedAt.slice(0, 10);
        return d === rowDate;
      });
      const dayTotal = dayRows.reduce((sum, r) => {
        const amt =
          r._type === "voucher"
            ? parseFloat(String(r.data.totalAmount || "0"))
            : parseFloat(String(r.data.itemsTotal || "0"));
        return sum + amt;
      }, 0);
      mobileItems.push(
        <div
          key={`m-date-${rowDate}`}
          className="sticky top-0 z-10 bg-muted/60 backdrop-blur-xs px-3 py-1.5 flex items-center justify-between border-b"
        >
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {formatDisplayDate(parseISO(rowDate))}
            <span className="ms-1.5 font-normal normal-case opacity-70">
              · {dayRows.length}{" "}
              {dayRows.length === 1 ? <DaybookMessage k="daybook.entry" /> : <DaybookMessage k="daybook.entries" />}
            </span>
          </span>
          {!hideAmounts && (
            <span className="text-xs font-mono font-medium text-muted-foreground">{formatAmount(dayTotal)}</span>
          )}
        </div>
      );
      mobileLastDate = rowDate;
    }

    if (row._type === "offload") {
      const o = row.data;
      renderOffloadRow(o, mobileItems, hideAmounts, formatAmount, navigate);
    } else {
      const voucher = row.data as Voucher;
      const { isDvPendingSync, dvid } = classifyPendingSync(voucher);
      const isDvHidden = hiddenRowIds.has(dvid);
      const isLockedType = voucher.voucherType === "Sales" || voucher.voucherType === "Purchase";
      const voucherLocked = isVoucherMutationBlocked(voucher);
      const lockLabel = voucherLockLabel(voucher);
      const vDesc = mobileVoucherDescription(voucher, accountNameCache);
      const renderMobileIconButton = () => (
        <div
          key={`m-${dvid}`}
          data-history-row={dvid}
          data-testid={`row-voucher-mobile-${voucher.id}`}
          className={voucherRowClass(isDvHidden, showHidden, isDvPendingSync)}
        >
          {/* Left: badge + description */}
          <div
            className="flex-1 min-w-0 cursor-pointer"
            {...activationProps(() => {
              if (!isDvPendingSync) handleView(voucher);
            })}
          >
            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
              {isAngolaTrade(voucher) ? <TradeBadges /> : (<Badge {...getVoucherTypeBadge(voucher.voucherType)}>{voucher.voucherType}</Badge>)}
              {isDvPendingSync && (
                <Badge variant="warning" className="text-xs">
                  <DaybookMessage k="daybook.pending" />
                </Badge>
              )}
              {voucher.optional && (
                <Badge variant="outline" className="text-xs">
                  <DaybookMessage k="daybook.optional" />
                </Badge>
              )}
              {isDvHidden && (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  <DaybookMessage k="daybook.hidden" />
                </Badge>
              )}
              {voucherLocked && (
                <Badge variant="outline" className="text-xs gap-1">
                  <Lock className="w-3 h-3" /> {lockLabel}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground truncate">{isAngolaTrade(voucher) ? tradeDescription : vDesc || voucher.voucherNumber}</p>
          </div>

          {/* Right: amount + actions */}
          <div className="flex flex-col items-end gap-1 shrink-0">
            {renderVoucherAmount(hideAmounts, voucher, formatAmount)}
            {!isDvPendingSync && (
              <div className="flex gap-0.5">
                <ViewVoucherButton handleView={handleView} voucher={voucher} />
                {voucherLocked ? (
                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled title={lockLabel ?? undefined}>
                    <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                  </Button>
                ) : (
                  renderLockedActions(isLockedType, handleEdit, voucher, canEdit)
                )}
                {canModifyVoucher(voucher, canEdit, canDelete, voucherLocked, linkedVoucherIds) && (
                  <MobileIconButton
                    onClick={() => handleDelete(voucher)}
                    label={daybookText("daybook.delete2", { voucherNumber: voucher.voucherNumber })}
                    testId={`button-delete-mobile-${voucher.id}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  </MobileIconButton>
                )}
              </div>
            )}
          </div>
        </div>
      );
      mobileItems.push(renderMobileIconButton());
    }
  }

  if (daybookMobileWindow.bottomSpacerHeight > 0) {
    mobileItems.push(
      <div
        key="daybook-mobile-spacer-bottom"
        aria-hidden="true"
        data-testid="daybook-mobile-spacer-bottom"
        style={{ height: daybookMobileWindow.bottomSpacerHeight }}
      />
    );
  }

  return { mobileItems };
}

function ViewVoucherButton({ handleView, voucher }: { handleView: (v: Voucher) => void; voucher: Voucher }) {
  return (
    <MobileIconButton
      onClick={() => handleView(voucher)}
      label={daybookText("daybook.view2", { voucherNumber: voucher.voucherNumber })}
      testId={`button-view-mobile-${voucher.id}`}
    >
      <Eye className="w-3.5 h-3.5" />
    </MobileIconButton>
  );
}
