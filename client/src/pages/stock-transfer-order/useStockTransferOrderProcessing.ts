// Extracted from ./useStockTransferOrderModel.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { OrderItem } from "../stocktransferorder/types";
import { useStockTransferOrderWorkflows } from "./useStockTransferOrderWorkflows";
import { isGloballyHandledError, useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { useStockTransferOrderSelection } from "./useStockTransferOrderSelection";
import { useStockTransferOrderItemActions } from "./useStockTransferOrderItemActions";
import { chargeAmountUsd, isTransferBaleUnit, type StockTransferCharge } from "./stockTransferCharges";
import { API } from "@/lib/api/endpoints";

function buildChargeRequest(
  charges: readonly StockTransferCharge[],
  data: { orderItems: OrderItem[]; optional: boolean },
  editVoucherId: number | null,
  draftKey: string | null
) {
  if (charges.length === 0) {
    // An uncertain charged submit cannot become a second uncharged transfer
    // merely because the draft charges were removed before retrying.
    try {
      const existingId = draftKey ? localStorage.getItem(`${draftKey}:charge-request`) : null;
      return existingId && !editVoucherId ? { clientRequestId: existingId } : {};
    } catch {
      return {};
    }
  }
  if (!navigator.onLine) throw new Error("Go online before posting transfer charges.");
  if (editVoucherId || data.optional) throw new Error("Charged orders must be finalized as new transfers.");
  if (!data.orderItems.every((item) => isTransferBaleUnit(item.uom))) {
    throw new Error("Charges can only be allocated to bale items.");
  }
  const rows = charges.map((charge) => ({
    description: charge.description.trim(), debitAccountId: Number(charge.debitAccountId),
    creditAccountId: Number(charge.creditAccountId), amount: charge.amount, currency: charge.currency,
    fxRateToUsd: charge.fxRateToUsd,
  }));
  if (rows.some((row, index) => !row.description || !row.debitAccountId || !row.creditAccountId ||
      row.debitAccountId === row.creditAccountId || chargeAmountUsd(charges[index]) === null)) {
    throw new Error("Complete each charge with Inventory, a liability account, a positive amount and any required exchange rate.");
  }
  if (!draftKey) throw new Error("Unable to store a safe retry ID for this order.");
  // Keep the request ID across a refresh or lost response. A changed payload
  // with that ID is refused by the server if the first one already committed.
  const key = `${draftKey}:charge-request`;
  const clientRequestId = localStorage.getItem(key) || crypto.randomUUID();
  localStorage.setItem(key, clientRequestId);
  return { charges: rows, clientRequestId };
}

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

  const processOrderMutation = useMutation({
    mutationFn: async (data: {
      orderItems: OrderItem[];
      destinationLocationId: number;
      voucherDate: string;
      optional: boolean;
    }) => {
      if (hasDraft) throw new Error("Restore or discard the local draft before posting.");
      if (existingTransfer?.chargeVoucherId) throw new Error("A posted charged order cannot be edited independently.");
      const chargeRequest = buildChargeRequest(charges, data, editVoucherId, draftKey);
      if (editVoucherId && existingTransfer?.id) {
        const wasOptional = existingVoucher?.optional === true;
        const wantOptional = data.optional;
        const isFinalizingTransfer = wasOptional && !wantOptional;
        const persistedDescription =
          existingTransfer.notes?.trim() ||
          existingVoucher?.description?.trim() ||
          `Stock Transfer Order - ${data.orderItems.length} items`;
        await apiRequest("PATCH", `/api/vouchers/${editVoucherId}`, {
          voucherDate: data.voucherDate,
          description: persistedDescription,
          ...(wantOptional ? { optional: true } : {}),
        });
        const response = await apiRequest("PUT", `/api/stock-transfers/${existingTransfer.id}`, {
          destinationLocationId: data.destinationLocationId,
          notes: persistedDescription,
          items: data.orderItems.map((item) => ({
            stockItemId: item.stockItemId,
            sourceLocationId: item.sourceLocationId,
            quantity: item.quantity,
            rate: item.rate,
          })),
        });
        if (isFinalizingTransfer) {
          await apiRequest("POST", `/api/vouchers/${editVoucherId}/finalize`, {});
        }
        return response.json();
      }

      const response = await apiRequest("POST", "/api/stock-transfer-orders", {
        destinationLocationId: data.destinationLocationId,
        notes: `Stock Transfer Order - ${data.orderItems.length} items`,
        voucherDate: data.voucherDate,
        optional: data.optional,
        ...chargeRequest,
        items: data.orderItems.map((item) => ({
          stockItemId: item.stockItemId,
          sourceLocationId: item.sourceLocationId,
          quantity: item.quantity.toString(),
        })),
      });
      return response.json();
    },
    onSuccess: () => {
      try { if (draftKey) { localStorage.removeItem(draftKey); localStorage.removeItem(`${draftKey}:charge-request`); } } catch { /* The transfer is already saved. */ }
      setAutosaveStatus("idle");
      setCharges([]);
      toast({
        title: editVoucherId ? "Order Updated" : "Order Processed",
        description: editVoucherId
          ? "Successfully updated stock transfer voucher"
          : "Successfully created stock transfer voucher",
      });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, editVoucherId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      if (editVoucherId) navigate("/daybook");
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Failed to process order",
        variant: "destructive",
      });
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
    const errors = validateOrder();
    if (errors.length > 0) {
      setValidationErrors(errors);
      toast({
        title: "Cannot Process",
        description: "Please fix validation errors first",
        variant: "destructive",
      });
      return;
    }
    if (!destinationLocationId) return;

    setIsProcessing(true);
    // A failed save is reported by the mutation's onError and keeps the order for another try.
    processOrderMutation.mutate(
      { orderItems, destinationLocationId, voucherDate: format(transferDate, "yyyy-MM-dd"), optional: isOptional },
      {
        onSuccess: () => {
          if (!editVoucherId) setOrderItems([]);
          setValidationErrors([]);
        },
        onSettled: () => setIsProcessing(false),
      }
    );
  };

  const totalBales = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  return { handleProcessOrder, totalBales, workflows };
}
