// Extracted from ./useFactoryContainerLoadingScanModelPart2.ts
import { useMutation } from "@tanstack/react-query";
import type { CreateLoadingOrderResponse } from "./types";
import { useFactoryContainerLoadingScanModelPart1 } from "./useFactoryContainerLoadingScanModelPart1";

export function useFactoryContainerLoadingScanModelPart2Part1(
  modeApiRequest: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["modeApiRequest"],
  setOrderId: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["setOrderId"],
  setIsResuming: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["setIsResuming"],
  navigate: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["navigate"],
  toast: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["toast"],
  scannerRef: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanModelPart1>>,
    | "capacityProformaId"
    | "ignoreProformaRef"
    | "language"
    | "modeApiRequest"
    | "navigate"
    | "orderId"
    | "proformas"
    | "recordChanges"
    | "refreshSharedLoadingQueues"
    | "scanSubmissionInFlightRef"
    | "scannerRef"
    | "scheduleFlashReset"
    | "selectedLocationId"
    | "selectedProformaId"
    | "setBaleToDelete"
    | "setCameraScanFeedback"
    | "setExpandedGroups"
    | "setImportPreview"
    | "setImportRefNumbers"
    | "setIsResuming"
    | "setLastScannedRef"
    | "setLoadingNote"
    | "setOrderId"
    | "setPendingBypassBaleRef"
    | "setPendingBypassOverloadRef"
    | "setScanCode"
    | "setScanFlash"
    | "setShowEmptyContainerConfirm"
    | "setShowFinalizeDialog"
    | "setShowImportDialog"
    | "setShowLastScannedPopup"
    | "setShowScanErrorPopup"
    | "setShowScanSuccessPopup"
    | "toast"
    | "tr"
  >["scannerRef"]
) {
  const createOrderMutation = useMutation({
    mutationFn: async (data: {
      customerId: number;
      proformaIdUsed: number | null;
      locationId: number;
      orderDate: string;
      containerNotes?: string;
    }) => {
      const res = await modeApiRequest("POST", "/api/factory/customer-orders-loading", data);
      return await res.json();
    },
    onSuccess: (data: CreateLoadingOrderResponse) => {
      setOrderId(data.id);
      setIsResuming(false);
      // Canonicalize the newly-created loading in the URL. This prevents a
      // refresh or same-route navigation from snapping back to an older order.
      navigate(`/factory/sales/loading/new?orderId=${data.id}`);
      toast({
        title: "Loading order created",
        description: `Loading #${data.id} is separate and ready for scanning`,
      });
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: "Save failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
  return { createOrderMutation };
}
