/** The questions asked before a charged Stock Transfer Order changes stock or accounts. */
import { confirmAction } from "@/components/ConfirmHost";
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import type { ExistingStockTransfer } from "../stocktransferorder/types";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

export function confirmRepost(isOptional: boolean) {
  return confirmAction({
    title: isOptional
      ? stockTransferOrderText("stock-transfer-order.reopenAsOptional")
      : stockTransferOrderText("stock-transfer-order.postThisTransferAgain"),
    description: isOptional
      ? stockTransferOrderText("stock-transfer-order.keepThisVoucherNumber")
      : stockTransferOrderText("stock-transfer-order.thisMovesTheBales"),
    confirmText: isOptional
      ? stockTransferOrderText("stock-transfer-order.reopenAsOptional2")
      : stockTransferOrderText("stock-transfer-order.postTransferAgain"),
    tone: "destructive",
  });
}

export function confirmMakeOptional() {
  return confirmAction({
    title: stockTransferOrderText("stock-transfer-order.makeThisTransferOptional"),
    description: stockTransferOrderText("stock-transfer-order.returnTheBalesTo"),
    confirmText: stockTransferOrderText("stock-transfer-order.makeOptional"),
    tone: "destructive",
  });
}

export function confirmRemoveDraftCharges(isOptional: boolean) {
  return confirmAction({
    title: stockTransferOrderText("stock-transfer-order.removeAllDraftCharges"),
    description: isOptional
      ? stockTransferOrderText("stock-transfer-order.thisSavesTheOptional")
      : stockTransferOrderText("stock-transfer-order.thisFinalizesTheTransfer"),
    confirmText: isOptional
      ? stockTransferOrderText("stock-transfer-order.removeAndSave")
      : stockTransferOrderText("stock-transfer-order.removeAndFinalize"),
    tone: "destructive",
  });
}

/** Only a posted charged order can be reversed, and only after the user confirms its effects. */
export async function confirmChargedReversal(transfer: ExistingStockTransfer | undefined) {
  if (!transfer?.chargeRevision || transfer.chargeLifecycleStatus !== "posted") return false;
  return confirmAction({
    title: stockTransferChargeText("confirmReverse"),
    description: stockTransferChargeText("reverseEffects"),
    confirmText: stockTransferChargeText("reverseConfirm"),
    tone: "destructive",
  });
}
