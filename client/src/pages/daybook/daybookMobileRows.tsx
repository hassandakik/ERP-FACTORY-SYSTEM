import type { JSX } from "react";
import type { OffloadListItem } from "./types";
import { Package, Eye, ExternalLink, Lock, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Voucher } from "./types";
import type { DaybookTableProps } from "./daybookTableProps";

export function mobileVoucherDescription(voucher: Voucher, accountNameCache: DaybookTableProps["accountNameCache"]) {
  return (
    voucher.description ||
    (["Payment", "Receipt", "Journal"].includes(voucher.voucherType) && accountNameCache[voucher.id]
      ? accountNameCache[voucher.id]
      : null)
  );
}

export function MobileIconButton(props: {
  onClick: () => void;
  label: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7"
      onClick={props.onClick}
      aria-label={props.label}
      data-testid={props.testId}
    >
      {props.children}
    </Button>
  );
}

export function renderVoucherActions(
  voucher: Voucher,
  canEdit: (v: Voucher) => boolean,
  canDelete: () => boolean,
  voucherLocked: boolean,
  linkedVoucherIds: ReadonlySet<number>
) {
  return (
    !voucher.retailPurchaseId &&
    (voucher.retailTransferId
      ? canEdit(voucher) && voucher.retailTransferStatus === "received"
      : canDelete() && (!voucherLocked || linkedVoucherIds.has(voucher.id)))
  );
}

export function renderLockedActions(
  isLockedType: boolean,
  handleEdit: (v: Voucher) => void,
  voucher: Voucher,
  canEdit: (v: Voucher) => boolean
) {
  return isLockedType ? (
    <MobileIconButton
      onClick={() => handleEdit(voucher)}
      label={`Edit ${voucher.voucherNumber}`}
      testId={`button-edit-mobile-${voucher.id}`}
    >
      <Lock className="w-3.5 h-3.5 text-muted-foreground" />
    </MobileIconButton>
  ) : canEdit(voucher) ? (
    <MobileIconButton
      onClick={() => handleEdit(voucher)}
      label={`Edit ${voucher.voucherNumber}`}
      testId={`button-edit-mobile-${voucher.id}`}
    >
      <Pencil className="w-3.5 h-3.5" />
    </MobileIconButton>
  ) : null;
}

export function renderVoucherAmount(
  hideAmounts: boolean,
  voucher: Voucher,
  formatAmount: (amt: number | string | null | undefined) => string
) {
  return (
    !hideAmounts && (
      <span className="font-mono text-sm font-medium">
        {voucher.retailTransferId ? "—" : formatAmount(voucher.totalAmount)}
      </span>
    )
  );
}

export function voucherRowClass(isDvHidden: boolean, showHidden: boolean, isDvPendingSync: boolean) {
  return cn(
    "flex items-center gap-3 px-3 py-2.5 border-b",
    isDvHidden && showHidden && "opacity-50",
    isDvPendingSync && "opacity-75"
  );
}

export function getVoucherSyncState(voucher: Voucher) {
  const isDvPendingSync = voucher.id < 0 && !voucher.retailTransferId && !voucher.retailPurchaseId;
  const dvid = `voucher-${voucher.id}`;
  return { isDvPendingSync, dvid };
}

export function renderOffloadRow(
  o: OffloadListItem,
  mobileItems: JSX.Element[],
  hideAmounts: boolean,
  formatAmount: (amt: number | string | null | undefined) => string,
  navigate: (path: string) => void
) {
  const rid = `offload-${o.id}`;
  mobileItems.push(
    <div
      key={`m-${rid}`}
      data-history-row={rid}
      data-testid={`row-offload-mobile-${o.id}`}
      className="flex items-center gap-3 px-3 py-2.5 border-b active:bg-muted/30"
    >
      <div className="flex-1 min-w-0">
        <Badge variant="warning" className="mb-1">
          <Package className="w-3 h-3 me-1" />
          Offload
        </Badge>
        {o.suspended && (
          <Badge variant="outline" data-testid={`badge-offload-suspended-mobile-${o.id}`} className="text-xs ms-1">
            Suspended
          </Badge>
        )}
        <p className="text-sm text-muted-foreground truncate">
          {o.containerNumber}
          {o.locationName ? ` — ${o.locationName}` : ""}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        {!hideAmounts && <span className="font-mono text-sm font-medium">{formatAmount(Number(o.itemsTotal))}</span>}
        <div className="flex gap-0.5">
          <MobileIconButton
            onClick={() => navigate(`/offloads/${o.id}`)}
            label={`View offload ${o.containerNumber}`}
            testId={`button-view-offload-mobile-${o.id}`}
          >
            <Eye className="w-3.5 h-3.5" />
          </MobileIconButton>
          <MobileIconButton
            onClick={() => navigate(`/containers/${o.containerId}`)}
            label={`Open container ${o.containerNumber}`}
            testId={`button-goto-container-mobile-${o.id}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </MobileIconButton>
        </div>
      </div>
    </div>
  );
}
