// Extracted from ./useStockTransferOrderModel.tsx to keep that module under the source-size cap.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { useMutation } from "@tanstack/react-query";
import { toIsoLocalDate } from "@/lib/format/dates";
import { useStockTransferOrderWorkflows } from "./useStockTransferOrderWorkflows";
import { isGloballyHandledError, useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { useStockTransferOrderSelection } from "./useStockTransferOrderSelection";
import { useStockTransferOrderItemActions } from "./useStockTransferOrderItemActions";
import { confirmAction } from "@/components/ConfirmHost";
import { useSaveErrorText } from "@/hooks/use-save-error-text";
import type { ExistingStockTransfer } from "../stocktransferorder/types";
import { matchesSavedDraft } from "./stockTransferChargeGuards";
import { orderShape, type ChargeOrderForm } from "./stockTransferChargeActions";
import {
  clearSubmittedDraft,
  invalidateSavedOrderQueries,
  savedOrderDestination,
  savedOrderToast,
  submitStockTransferOrder,
  type StockTransferOrderSaveResult,
} from "./stockTransferOrderSubmit";

export function useStockTransferOrderProcessing({
  draftKey,
  charges,
  hasDraft,
  destinationLocationId,
  editVoucherId,
  existingTransfer,
  existingVoucher,
  locations,
  mobileQty,
  mobileSelectedItemId,
  mobileSourceLocationId,
  navigate,
  orderItems,
  pickerQuantity,
  quantityPicker,
  selectedCompany,
  setAutosaveStatus,
  setCharges,
  setMobileQty,
  setMobileSelectedItemId,
  setMobileSheetOpen,
  setOrderItems,
  setQuantityPicker,
  setValidationErrors,
  sortOrderItems,
  stockItems,
  summaryData,
  toast,
  transferDate,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>> & Awaited<ReturnType<typeof useStockTransferOrderSelection>>,
  | "draftKey"
  | "charges"
  | "hasDraft"
  | "destinationLocationId"
  | "editVoucherId"
  | "existingTransfer"
  | "existingVoucher"
  | "locations"
  | "mobileQty"
  | "mobileSelectedItemId"
  | "mobileSourceLocationId"
  | "navigate"
  | "orderItems"
  | "pickerQuantity"
  | "quantityPicker"
  | "selectedCompany"
  | "setAutosaveStatus"
  | "setCharges"
  | "setMobileQty"
  | "setMobileSelectedItemId"
  | "setMobileSheetOpen"
  | "setOrderItems"
  | "setQuantityPicker"
  | "setValidationErrors"
  | "sortOrderItems"
  | "stockItems"
  | "summaryData"
  | "toast"
  | "transferDate"
>) {
  const { handleAddToOrder, removeFromOrder, handleMobileAddItem, validateOrder, handleValidate, handleExportOrder } =
    useStockTransferOrderItemActions({
      destinationLocationId,
      locations,
      mobileQty,
      mobileSelectedItemId,
      mobileSourceLocationId,
      orderItems,
      pickerQuantity,
      quantityPicker,
      selectedCompany,
      setMobileQty,
      setMobileSelectedItemId,
      setMobileSheetOpen,
      setOrderItems,
      setQuantityPicker,
      setValidationErrors,
      sortOrderItems,
      stockItems,
      summaryData,
      toast,
      transferDate,
    });

  const saveErrorText = useSaveErrorText();
  const processOrderMutation = useMutation({
    mutationFn: (data: ChargeOrderForm) =>
      submitStockTransferOrder({ hasDraft, draftKey, charges, editVoucherId, existingTransfer, existingVoucher }, data),
    onSuccess: (result: StockTransferOrderSaveResult) => {
      clearSubmittedDraft(draftKey);
      setAutosaveStatus("idle");
      setCharges([]);
      toast(savedOrderToast(result, editVoucherId));
      invalidateSavedOrderQueries(editVoucherId);
      const destination = savedOrderDestination(result, editVoucherId);
      if (destination) navigate(destination);
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      const description = error instanceof Error ? saveErrorText(error, error.message) : "Failed to process order";
      toast({ title: "Save failed", description, variant: "destructive" });
    },
  });
  return {
    handleAddToOrder,
    handleExportOrder,
    handleMobileAddItem,
    handleValidate,
    processOrderMutation,
    removeFromOrder,
    validateOrder,
  };
}

/** Only a posted charged order can be reversed, and only after the user confirms its effects. */
async function confirmChargedReversal(transfer: ExistingStockTransfer | undefined) {
  if (!transfer?.chargeRevision || transfer.chargeLifecycleStatus !== "posted") return false;
  return confirmAction({
    title: stockTransferChargeText("confirmReverse"),
    description: stockTransferChargeText("reverseEffects"),
    confirmText: stockTransferChargeText("reverseConfirm"),
    tone: "destructive",
  });
}

export function useStockTransferOrderSubmission({
  charges,
  destinationLocationId,
  editVoucherId,
  existingTransfer,
  existingVoucher,
  isOptional,
  locations,
  orderItems,
  processOrderMutation,
  revisions,
  setIsProcessing,
  setOrderItems,
  setValidationErrors,
  stockItems,
  summaryData,
  toast,
  transferDate,
  validateOrder,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>> &
    Awaited<ReturnType<typeof useStockTransferOrderProcessing>>,
  | "destinationLocationId"
  | "editVoucherId"
  | "existingTransfer"
  | "existingVoucher"
  | "isOptional"
  | "locations"
  | "orderItems"
  | "charges"
  | "processOrderMutation"
  | "revisions"
  | "setIsProcessing"
  | "setOrderItems"
  | "setValidationErrors"
  | "stockItems"
  | "summaryData"
  | "toast"
  | "transferDate"
  | "validateOrder"
>) {
  const workflows = useStockTransferOrderWorkflows({
    editVoucherId,
    existingTransfer,
    existingDescription: existingVoucher?.description,
    locations,
    stockItems,
    orderItems,
    setOrderItems,
    summaryData,
    destinationLocationId,
    transferDate,
    isOptional,
    revisionCount: revisions.length,
    validateOrder,
    setValidationErrors,
  });

  const handleProcessOrder = async () => {
    const chargeEdit = existingTransfer && (existingTransfer.chargeLifecycleStatus || charges.length > 0);
    const errors = chargeEdit ? [] : validateOrder();
    if (errors.length > 0) {
      setValidationErrors(errors);
      toast({ title: "Cannot Process", description: "Please fix validation errors first", variant: "destructive" });
      return;
    }
    if (!destinationLocationId) return;

    if (existingTransfer?.chargeLifecycleStatus === "reversed") {
      const confirmed = await confirmAction({
        title: isOptional ? "Reopen as Optional?" : "Post this transfer again?",
        description: isOptional
          ? "Keep this voucher number and save the charges without moving stock or posting accounts."
          : "This moves the bales to the destination again and posts the entered charges. The previous reversal stays in history.",
        confirmText: isOptional ? "Reopen as Optional" : "Post transfer again",
        tone: "destructive",
      });
      if (!confirmed) return;
    }
    const draft = existingTransfer?.chargeLifecycleStatus === "draft";
    if (draft && orderShape(orderItems) !== orderShape(existingTransfer.items ?? [])) {
      if (
        matchesSavedDraft(existingTransfer, charges) &&
        isOptional &&
        destinationLocationId === existingTransfer.destinationLocationId &&
        toIsoLocalDate(transferDate) === existingVoucher?.voucherDate?.slice(0, 10)
      ) {
        await workflows.handleSaveAsRevision();
      } else {
        toast({
          title: "Save item changes separately",
          description:
            "Restore the saved charges, date and destination, then use Save as Revision before changing charges.",
          variant: "destructive",
        });
      }
      return;
    }
    if (existingTransfer?.chargeLifecycleStatus === "posted" && isOptional) {
      const confirmed = await confirmAction({
        title: "Make this transfer Optional?",
        description:
          "Return the bales to their original locations and remove the posted charges from the linked accounts. The same voucher keeps the charges as a draft. Payments stay unchanged.",
        confirmText: "Make Optional",
        tone: "destructive",
      });
      if (!confirmed) return;
    }
    const clearDraftCharges = draft && charges.length === 0;
    if (clearDraftCharges) {
      const confirmed = await confirmAction({
        title: "Remove all draft charges?",
        description: isOptional
          ? "This saves the optional order without charges. Stock and accounts remain unchanged."
          : "This finalizes the transfer and moves stock without posting any additional charges.",
        confirmText: isOptional ? "Remove and save" : "Remove and finalize",
        tone: "destructive",
      });
      if (!confirmed) return;
    }
    setIsProcessing(true);
    // A failed save is reported by the mutation's onError and keeps the order for another try.
    processOrderMutation.mutate(
      {
        orderItems,
        destinationLocationId,
        voucherDate: toIsoLocalDate(transferDate),
        optional: isOptional,
        clearDraftCharges,
      },
      {
        onSuccess: () => {
          if (!editVoucherId) setOrderItems([]);
          setValidationErrors([]);
        },
        onSettled: () => setIsProcessing(false),
      }
    );
  };

  const reverseChargedOrder = async () => {
    if (!destinationLocationId || !(await confirmChargedReversal(existingTransfer))) return;
    setIsProcessing(true);
    processOrderMutation.mutate(
      {
        orderItems,
        destinationLocationId,
        voucherDate: toIsoLocalDate(transferDate),
        optional: false,
        reverseCharges: true,
      },
      { onSettled: () => setIsProcessing(false) }
    );
  };

  const totalBales = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  return { handleProcessOrder, reverseChargedOrder, totalBales, workflows };
}
