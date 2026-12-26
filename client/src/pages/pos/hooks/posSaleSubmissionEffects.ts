// What usePosSaleSubmission does around a save: pinning the closed-period
// correction revision, refreshing the queries a sale changes and announcing a
// closed-period correction (which is not a replacement POS receipt).
import { useRef } from "react";
import { queryClient, invalidateCustomerBalances, keyStartsWith } from "@/lib/queryClient";
import { invalidateLocationInventoryQueries } from "@/api/inventoryApi";
import type { Location, PosEditVoucher, PosToast } from "../pos-components/posTypes";
import { API } from "@/lib/api/endpoints";
import { posText } from "@/i18n/catalog/pos";

/** Pin the loaded correction revision to this editing session. A background
 * refetch must not authorize a stale cart against a newer revision. */
export function usePinnedCorrectionRevision(editVoucherId: string | undefined, editVoucher?: PosEditVoucher | null) {
  const revisionRef = useRef<{ id: string; revision: number } | null>(null);
  if (!editVoucherId) revisionRef.current = null;
  else if (editVoucher?.closedPosPriceCorrection && revisionRef.current?.id !== editVoucherId) {
    revisionRef.current = { id: editVoucherId, revision: editVoucher.closedPosPriceCorrection.revision };
  }
  return () => (revisionRef.current?.id === editVoucherId ? revisionRef.current?.revision : undefined);
}

type SavedSaleResponse = {
  location?: { id?: number } | null;
  voucher?: { customerId?: number | null } | null;
};

export function invalidatePosSaleQueries(
  data: SavedSaleResponse,
  scope: {
    activeLocation: Location | null;
    editVoucher?: PosEditVoucher | null;
    editVoucherId?: string;
    isSpCompany?: boolean;
  }
) {
  const { activeLocation, editVoucher, editVoucherId, isSpCompany } = scope;
  const locationId = activeLocation?.id || data.location?.id || editVoucher?.locationId;
  if (isSpCompany) {
    void queryClient.invalidateQueries({ queryKey: [API.sp.stock.path] });
    void queryClient.invalidateQueries({ queryKey: [API.sp.goldenCoastCashTransferReadiness.path] });
  }
  // A Supplier Partner's POS reads the shop's quantities from the same inventory list.
  invalidateLocationInventoryQueries(locationId);
  void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
  if (editVoucherId) void queryClient.invalidateQueries({ queryKey: [`${API.vouchers.root.path}/${editVoucherId}`] });
  if (isSpCompany) {
    void queryClient.invalidateQueries({ predicate: keyStartsWith(API.sp.profitReport.path) });
  }
  invalidateCustomerBalances(data?.voucher?.customerId ?? undefined);
}

/** Announce a closed-period correction; true when the save was one (no receipt follows). */
export function announceClosedPeriodCorrection(
  data: { closedPeriodCorrection?: unknown; message?: string; correctionAmount?: unknown },
  toast: PosToast,
  onCorrectionSaved?: () => void
) {
  if (data.closedPeriodCorrection !== true) return false;
  toast({
    title: posText("pos.saleNotice.closedPeriodCorrectionSaved"),
    description: posText("pos.messageDifferenceUsdCorrectionamount", {
      message: data.message,
      correctionAmount: String(data.correctionAmount),
    }),
  });
  onCorrectionSaved?.();
  return true;
}
