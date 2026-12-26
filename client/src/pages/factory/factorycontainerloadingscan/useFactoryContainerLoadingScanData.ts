// Extracted from ./useFactoryContainerLoadingScanModel.ts to keep that module under the source-size cap.
import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { ProformaCapacitySnapshot } from "@/lib/proformaCapacity";
import type { BaleRemoval } from "./types";
import { useFactoryContainerLoadingScanUiState } from "./useFactoryContainerLoadingScanUiState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
const PENDING_LOADINGS_SUMMARY_QUERY = "/api/factory/customer-orders?status=LOADING&profile=summary&pageSize=250";

const PRIORITY_SCAN_CONFIGS_QUERY = "/api/factory/customer-orders/loading-list/priority-scan-configs";

export function useFactoryContainerLoadingScanData() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const factoryContainerLoadingScanUiState = useFactoryContainerLoadingScanUiState();
  const {
    toast,
    navigate,
    language,
    tr,
    modeApiRequest,
    recordChanges,
    canCreateLoading,
    selectedCustomerId,
    setSelectedCustomerId,
    selectedLocationId,
    setSelectedLocationId,
    orderDate,
    orderId,
    setOrderId,
    isResuming,
    setIsResuming,
    loadingNote,
    setLoadingNote,
    scanCode,
    setScanCode,
    scanFlash,
    setScanFlash,
    cameraScanFeedback,
    setCameraScanFeedback,
    showScanSuccessPopup,
    setShowScanSuccessPopup,
    showScanErrorPopup,
    setShowScanErrorPopup,
    pendingBypassBaleRef,
    setPendingBypassBaleRef,
    pendingBypassOverloadRef,
    setPendingBypassOverloadRef,
    ignoreProforma,
    showFinalizeDialog,
    setShowFinalizeDialog,
    finalizeDate,
    setFinalizeDate,
    expandedGroups,
    setExpandedGroups,
    viewMode,
    setViewMode,
    lastScannedRef,
    setLastScannedRef,
    showLastScannedPopup,
    setShowLastScannedPopup,
    showImportDialog,
    setShowImportDialog,
    importMode,
    setImportMode,
    importPreview,
    setImportPreview,
    importRefNumbers,
    setImportRefNumbers,
    showPendingWarning,
    setShowPendingWarning,
    pendingOrders,
    setPendingOrders,
    baleToDelete,
    setBaleToDelete,
    showEmptyContainerConfirm,
    setShowEmptyContainerConfirm,
    showRemovalLog,
    setShowRemovalLog,
    selectedProformaId,
    setSelectedProformaId,
    scannerRef,
    importFileRef,
    ignoreProformaRef,
    scanSubmissionInFlightRef,
    scheduleFlashReset,
    toggleIgnoreProforma,
    customerId,
    customers,
    locations,
    proformas,
    activeProformas,
    orderDetail,
  } = factoryContainerLoadingScanUiState;

  // Reopened orders retain the original confirmed loading date. Show that
  // same date when re-opening Validate Loading instead of displaying today.
  useEffect(() => {
    if (!showFinalizeDialog) return;
    setFinalizeDate(orderDetail?.loadingFinalizedAt?.slice(0, 10) ?? toIsoLocalDate(new Date()));
  }, [showFinalizeDialog, orderDetail?.loadingFinalizedAt, setFinalizeDate]);

  const selectedCapacityProformaId =
    selectedProformaId && selectedProformaId !== "none" ? Number(selectedProformaId) : null;
  const capacityProformaId = orderDetail?.proformaIdUsed ?? selectedCapacityProformaId;
  const capacityQuery = useQuery<ProformaCapacitySnapshot>({
    queryKey: ["/api/factory/customer-proformas/capacity", capacityProformaId, orderId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (orderId) params.set("currentOrderId", String(orderId));
      const suffix = params.size ? `?${params.toString()}` : "";
      const res = await fetch(`/api/factory/customer-proformas/${capacityProformaId}/capacity${suffix}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-loading.failedToFetchProforma"));
      const snapshot = (await res.json()) as ProformaCapacitySnapshot;
      if (orderId && snapshot.currentOrderId !== orderId) {
        throw new Error(t("factory-loading.proformaCapacityReturnedFor"));
      }
      return snapshot;
    },
    enabled: !!capacityProformaId,
    staleTime: 0,
  });
  const proformaCapacity = capacityQuery.data ?? null;
  const selectedProformaExhausted =
    !!selectedCapacityProformaId &&
    proformaCapacity?.proformaId === selectedCapacityProformaId &&
    proformaCapacity.remainingTotalQty <= 0;

  const refreshSharedLoadingQueues = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: [PENDING_LOADINGS_SUMMARY_QUERY],
      refetchType: "active",
    });
    void queryClient.invalidateQueries({
      queryKey: [PRIORITY_SCAN_CONFIGS_QUERY],
      refetchType: "active",
    });
  }, []);

  const { data: baleRemovals = [] } = useQuery<BaleRemoval[]>({
    queryKey: [API.factory.customerOrders.path, orderId, "bale-removals"],
    queryFn: createQueryFn({ orderId, t }),
    // Load the log while the order is active so the collapsed section can
    // discover that it has entries and render itself.
    enabled: !!orderId,
    staleTime: 30_000,
  });

  useRestoreResumedOrder({
    isResuming,
    orderDetail,
    orderId,
    setSelectedCustomerId,
    setSelectedLocationId,
    setLoadingNote,
    scannerRef,
  });
  return {
    activeProformas,
    baleRemovals,
    baleToDelete,
    cameraScanFeedback,
    canCreateLoading,
    capacityProformaId,
    capacityQuery,
    customerId,
    customers,
    expandedGroups,
    finalizeDate,
    ignoreProforma,
    ignoreProformaRef,
    importFileRef,
    importMode,
    importPreview,
    importRefNumbers,
    isResuming,
    language,
    lastScannedRef,
    loadingNote,
    locations,
    modeApiRequest,
    navigate,
    orderDate,
    orderDetail,
    orderId,
    pendingBypassBaleRef,
    pendingBypassOverloadRef,
    pendingOrders,
    proformaCapacity,
    proformas,
    recordChanges,
    refreshSharedLoadingQueues,
    scanCode,
    scanFlash,
    scanSubmissionInFlightRef,
    scannerRef,
    scheduleFlashReset,
    selectedCustomerId,
    selectedLocationId,
    selectedProformaExhausted,
    selectedProformaId,
    setBaleToDelete,
    setCameraScanFeedback,
    setExpandedGroups,
    setFinalizeDate,
    setImportMode,
    setImportPreview,
    setImportRefNumbers,
    setIsResuming,
    setLastScannedRef,
    setLoadingNote,
    setOrderId,
    setPendingBypassBaleRef,
    setPendingBypassOverloadRef,
    setPendingOrders,
    setScanCode,
    setScanFlash,
    setSelectedCustomerId,
    setSelectedLocationId,
    setSelectedProformaId,
    setShowEmptyContainerConfirm,
    setShowFinalizeDialog,
    setShowImportDialog,
    setShowLastScannedPopup,
    setShowPendingWarning,
    setShowRemovalLog,
    setShowScanErrorPopup,
    setShowScanSuccessPopup,
    setViewMode,
    showEmptyContainerConfirm,
    showFinalizeDialog,
    showImportDialog,
    showLastScannedPopup,
    showPendingWarning,
    showRemovalLog,
    showScanErrorPopup,
    showScanSuccessPopup,
    toast,
    toggleIgnoreProforma,
    tr,
    viewMode,
  };
}

/**
 * When resuming: fill the setup card from the order, once per order, so the scans
 * use the order's own location even when another customer was being set up.
 */
function useRestoreResumedOrder({
  isResuming,
  orderDetail,
  orderId,
  setSelectedCustomerId,
  setSelectedLocationId,
  setLoadingNote,
  scannerRef,
}: Pick<
  ReturnType<typeof useFactoryContainerLoadingScanUiState>,
  | "isResuming"
  | "orderDetail"
  | "orderId"
  | "setSelectedCustomerId"
  | "setSelectedLocationId"
  | "setLoadingNote"
  | "scannerRef"
>) {
  const restoredOrderId = useRef<number | null>(null);
  useEffect(() => {
    if (!orderId) restoredOrderId.current = null;
    if (!isResuming || !orderDetail || restoredOrderId.current === orderId) return;
    restoredOrderId.current = orderId;
    setSelectedCustomerId(String(orderDetail.customerId));
    setSelectedLocationId(String(orderDetail.locationId || ""));
    setLoadingNote(orderDetail.containerNotes || "");
    setTimeout(() => scannerRef.current?.focus(), 200);
  }, [isResuming, orderDetail, orderId, setSelectedCustomerId, setSelectedLocationId, setLoadingNote, scannerRef]);
}

function createQueryFn({ orderId, t }: { orderId: number | null; t: typeof factoryLoadingText }) {
  return async () => {
    const res = await fetch(`/api/factory/customer-orders/${orderId}/bale-removals`, { credentials: "include" });
    if (!res.ok) throw new Error(t("factory-loading.failedToFetchRemoval"));
    return res.json();
  };
}
