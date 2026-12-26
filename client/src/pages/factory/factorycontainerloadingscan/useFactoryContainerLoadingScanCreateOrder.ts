import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useFactoryContainerLoadingScanMutations.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import type { CreateLoadingOrderResponse } from "./types";
import { useFactoryContainerLoadingScanData } from "./useFactoryContainerLoadingScanData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryContainerLoadingScanCreateOrder(
  modeApiRequest: Pick<
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>>,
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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const createOrderMutation = useRecordChangeMutation({
    mutationFn: createOrderRequest({ modeApiRequest }),
    onSuccess: (data: CreateLoadingOrderResponse) => {
      setOrderId(data.id);
      setIsResuming(false);
      // Canonicalize the newly-created loading in the URL. This prevents a
      // refresh or same-route navigation from snapping back to an older order.
      navigate(`/factory/sales/loading/new?orderId=${data.id}`);
      toast({
        title: t("factory-loading.loadingOrderCreated"),
        description: t("factory-loading.loadingIsSeparateAnd", { id: String(data.id) }),
      });
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });
  return { createOrderMutation };
}

function createOrderRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async (data: {
    customerId: number;
    proformaIdUsed: number | null;
    locationId: number;
    orderDate: string;
    containerNotes?: string;
  }) => {
    const res = await modeApiRequest("POST", "/api/factory/customer-orders-loading", data);
    return await res.json();
  };
}
