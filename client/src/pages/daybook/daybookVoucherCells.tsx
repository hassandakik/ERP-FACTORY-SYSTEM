import { TableCell } from "@/components/ui/table";
import { Voucher } from "./types";

export function canModifyVoucher(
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

export function renderVoucherAmount(
  hideAmounts: boolean,
  voucher: Voucher,
  formatAmount: (amt: number | string | null | undefined) => string
) {
  return (
    !hideAmounts && (
      <TableCell className="text-end font-mono font-medium">
        {voucher.retailTransferId ? "—" : formatAmount(voucher.totalAmount)}
      </TableCell>
    )
  );
}

export function voucherDescription(voucher: Voucher, accountNameCache: Record<number, string>) {
  return (
    voucher.description ||
    (voucher.voucherType === "Payment" || voucher.voucherType === "Receipt" || voucher.voucherType === "Journal"
      ? `${voucher.voucherType}${accountNameCache[voucher.id] ? ` (${accountNameCache[voucher.id]})` : ""}`
      : "-")
  );
}

export function canExpandVoucher(
  isDvPendingSync: boolean,
  isExpanded: boolean,
  selectedRowId: string | null,
  dvid: string
) {
  return !isDvPendingSync && !isExpanded && selectedRowId !== dvid && "hover:bg-muted/40";
}

export function classifyPendingSync(voucher: Voucher) {
  const isDvPendingSync = voucher.id < 0 && !voucher.retailTransferId && !voucher.retailPurchaseId;
  const dvid = `voucher-${voucher.id}`;
  return { isDvPendingSync, dvid };
}
