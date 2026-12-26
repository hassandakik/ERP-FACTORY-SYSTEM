// Extracted from ./useStockTransferOrderModel.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { toIsoLocalDate } from "@/lib/format/dates";
import { useStockTransferOrderWorkflows } from "./useStockTransferOrderWorkflows";
import { isGloballyHandledError, useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { useStockTransferOrderSelection } from "./useStockTransferOrderSelection";
import { useStockTransferOrderItemActions } from "./useStockTransferOrderItemActions";
import {
  confirmChargedReversal,
  confirmMakeOptional,
  confirmRemoveDraftCharges,
  confirmRepost,
} from "./stockTransferOrderConfirmations";
import { useSaveErrorText } from "@/hooks/use-save-error-text";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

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
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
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
      const description =
        error instanceof Error
          ? saveErrorText(error, error.message)
          : stockTransferOrderText("stock-transfer-order.failedToProcessOrder");
      toast({ title: t("stock-transfer-order.saveFailed"), description, variant: "destructive" });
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
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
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

  /** A draft with charges takes changed items as a revision only while everything else is as saved. */
  const saveChangedDraftItems = async () => {
    if (
      matchesSavedDraft(existingTransfer, charges) &&
      isOptional &&
      destinationLocationId === existingTransfer?.destinationLocationId &&
      toIsoLocalDate(transferDate) === existingVoucher?.voucherDate?.slice(0, 10)
    ) {
      await workflows.handleSaveAsRevision();
      return;
    }
    toast({
      title: t("stock-transfer-order.saveItemChangesSeparately"),
      description: t("stock-transfer-order.restoreTheSavedCharges"),
      variant: "destructive",
    });
  };

  const handleProcessOrder = async () => {
    const chargeEdit = existingTransfer && (existingTransfer.chargeLifecycleStatus || charges.length > 0);
    const errors = chargeEdit ? [] : validateOrder();
    if (errors.length > 0) {
      setValidationErrors(errors);
      toast({
        title: t("stock-transfer-order.cannotProcess"),
        description: t("stock-transfer-order.pleaseFixValidationErrors"),
        variant: "destructive",
      });
      return;
    }
    if (!destinationLocationId) return;

    if (existingTransfer?.chargeLifecycleStatus === "reversed" && !(await confirmRepost(isOptional))) return;
    const draft = existingTransfer?.chargeLifecycleStatus === "draft";
    if (draft && orderShape(orderItems) !== orderShape(existingTransfer.items ?? [])) {
      await saveChangedDraftItems();
      return;
    }
    if (existingTransfer?.chargeLifecycleStatus === "posted" && isOptional && !(await confirmMakeOptional())) return;
    const clearDraftCharges = draft && charges.length === 0;
    if (clearDraftCharges && !(await confirmRemoveDraftCharges(isOptional))) return;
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
