// Extracted from ./OffloadDetail.tsx
import { sortOffloadItemsByName } from "@shared/offloadItemSort";
import type { useOffloadDetailData } from "./useOffloadDetailData";

export function useOffloadDetailTotals({ offload }: Pick<ReturnType<typeof useOffloadDetailData>, "offload">) {
  // Always show the stock lines by item name, even when the API/cache returns insertion order.
  const sortedItems = offload ? sortOffloadItemsByName(offload.items) : [];
  const itemsTotal = offload?.postedLandedValue != null
    ? Number(offload.postedLandedValue)
    : offload?.items.reduce((s, i) => s + Number(i.totalValue), 0) ?? 0;
  const hasSupplierReturns =
    !!offload && Number(offload.totalBales) > Number(offload.netTotalBales ?? offload.totalBales);
  const live = offload?.liveCharges;
  // Prefer live voucher amounts when available
  const displayDuties = live?.hasVouchers ? live.duties : Number(offload?.duties || 0);
  const displayOfficeCharges = live?.hasVouchers ? live.officeCharges : Number(offload?.officeCharges || 0);
  const displayTransportFees = live?.hasVouchers ? live.transportFees : Number(offload?.transportFees || 0);
  const displayTransferCharges = live?.hasVouchers ? live.transferCharges : Number(offload?.transferCharges || 0);
  // containerCharges (Freight, Discount, Document Charges) are always in additionalCharges — add regardless of live vouchers
  const storedAdditionalCharges = (offload?.additionalCharges || []).reduce((s, c) => s + Number(c.amount || 0), 0);
  const displayAddlCharges = live?.hasVouchers ? live.additionalCharges : 0;
  const displayOffloadTotal =
    (live?.hasVouchers
      ? live.totalOffloadCharges
      : displayDuties + displayOfficeCharges + displayTransportFees + displayTransferCharges + displayAddlCharges) +
    storedAdditionalCharges;
  return {
    sortedItems,
    itemsTotal,
    hasSupplierReturns,
    live,
    displayDuties,
    displayOfficeCharges,
    displayTransportFees,
    displayTransferCharges,
    displayAddlCharges,
    displayOffloadTotal,
  };
}