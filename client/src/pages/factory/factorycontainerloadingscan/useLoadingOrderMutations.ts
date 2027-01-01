import type { ClientErrorLike } from "@/lib/clientError";
import type { RefreshTargets } from "@/lib/refreshGroups";
/**
 * Order-maintenance mutations for the factory container loading scan model:
 * bale removal, emptying the container, Excel bulk import, finalize, and the
 * loading note. Extracted verbatim from useFactoryContainerLoadingScanModel;
 * the hooks run in the same order at the same call site.
 */
import { useSaveAction } from "@/hooks/use-save-action";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { keyStartsWith } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import type { LoadingOrderMutationsInput } from "./useLoadingOrderMutationsTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
export type { LoadingOrderMutationsInput } from "./useLoadingOrderMutationsTypes";

export function useLoadingOrderMutations({
  orderId,
  selectedLocationId,
  capacityProformaId,
  modeApiRequest,
  tr,
  navigate,
  refreshSharedLoadingQueues,
  scannerRef,
  ignoreProformaRef,
  setBaleToDelete,
  setShowEmptyContainerConfirm,
  setLastScannedRef,
  setShowLastScannedPopup,
  setPendingBypassBaleRef,
  setPendingBypassOverloadRef,
  setExpandedGroups,
  setScanCode,
  setShowImportDialog,
  setImportPreview,
  setImportRefNumbers,
  setOrderId,
  setIsResuming,
  setLoadingNote,
  setShowFinalizeDialog,
}: LoadingOrderMutationsInput) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  // Every mutation here changes an existing loading; read-only roles never run them.
  const recordChanges = useExistingRecordChangeAccess();
  const assertCanChange = () => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  };
  // A refresh already under way is enough for the open order.
  const refreshOrder = () =>
    refreshLists([{ queryKey: [API.factory.customerOrders.path, orderId], exact: true, refetchType: "active" }], {
      cancelRefetch: false,
    });
  /** Stock counts, and what is left to load on the chosen proforma. */
  const stockAndCapacity: RefreshTargets = [
    { queryKey: ["/api/factory/bale-stock-count"], refetchType: "active" },
    ...(capacityProformaId
      ? [{ queryKey: ["/api/factory/customer-proformas/capacity", capacityProformaId], refetchType: "active" as const }]
      : []),
  ];
  const removeBaleMutation = useSaveAction({
    mutationFn: async (baleId: number) => {
      assertCanChange();
      await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/bales/${baleId}`);
    },
    invalidate: [[API.factory.customerOrders.path, orderId, "bale-removals"], ...stockAndCapacity],
    success: t("factory-loading.baleRemoved"),
    onSaved: () => {
      refreshOrder();
      refreshSharedLoadingQueues();
      setBaleToDelete(null);
    },
    errorTitle: t("factory-loading.removeFailed"),
  });

  const emptyContainerMutation = useSaveAction({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/bales/empty`, {});
      return (await res.json()) as { removed: number };
    },
    invalidate: [[API.factory.customerOrders.path, orderId, "bale-removals"], ...stockAndCapacity],
    success: (data) => ({
      title: tr("containerEmptied"),
      description: data.removed === 1 ? tr("oneBaleReturned") : tr("manyBalesReturned", { count: data.removed }),
    }),
    onSaved: () => {
      refreshOrder();
      refreshSharedLoadingQueues();
      setShowEmptyContainerConfirm(false);
      setLastScannedRef(null);
      setShowLastScannedPopup(false);
      setPendingBypassBaleRef(null);
      setPendingBypassOverloadRef(null);
      setExpandedGroups(new Set());
      setScanCode("");
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    errorTitle: tr("couldNotEmptyContainer"),
  });

  const bulkImportMutation = useSaveAction({
    mutationFn: createBulkImportRequest({
      assertCanChange,
      selectedLocationId,
      ignoreProformaRef,
      modeApiRequest,
      orderId,
    }),
    invalidate: stockAndCapacity,
    success: (data) => importedMessage(data, t),
    onSaved: () => {
      refreshOrder();
      refreshSharedLoadingQueues();
      setShowImportDialog(false);
      setImportPreview([]);
      setImportRefNumbers([]);
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    errorTitle: t("factory-loading.importFailed"),
  });

  const finalizeMutation = useSaveAction({
    mutationFn: async (variables: {
      txDate?: string;
      overrideLoadingDate?: boolean;
      createCarryoverProforma?: boolean;
      createNextLoading?: boolean;
    }) => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/finalize-loading`, variables);
      return await res.json();
    },
    success: (data) => finalizedMessage(data, t),
    onSaved: (data) => {
      refreshLists([{ predicate: keyStartsWith(API.factory.customerOrders.path), refetchType: "active" }], {
        cancelRefetch: false,
      });
      const nextLoading = data?.nextLoading as { id: number; remainingBales: number } | undefined;
      if (nextLoading?.id) {
        // The next order is empty. Do not carry the previous container's
        // note, last-scanned reference, scanner input, or bypass state into it.
        setOrderId(nextLoading.id);
        setIsResuming(true);
        setLoadingNote("");
        setScanCode("");
        setLastScannedRef(null);
        setPendingBypassBaleRef(null);
        setPendingBypassOverloadRef(null);
        setShowFinalizeDialog(false);
        navigate(`/factory/sales/loading/new?orderId=${nextLoading.id}`);
        return;
      }
      setShowFinalizeDialog(false);
      navigate("/factory/invoicing?tab=invoices");
    },
    errorTitle: (error) =>
      orderId && needsDispatchComparison(error)
        ? {
            title: t("factory-loading.continueInDispatchComparison"),
            description: t("factory-loading.closeAndPostAll"),
          }
        : t("factory-loading.finalizeFailed"),
    onFailed: (error) => {
      if (!orderId || !needsDispatchComparison(error)) return;
      setShowFinalizeDialog(false);
      navigate(`/factory/sales/loading/dispatch/${orderId}/compare`);
    },
  });

  const saveNoteMutation = useSaveAction({
    mutationFn: async (note: string) => {
      assertCanChange();
      await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/loading-note`, { note });
    },
    success: t("factory-loading.noteSaved"),
    onSaved: () => {
      refreshLists([{ predicate: keyStartsWith(API.factory.customerOrders.path), refetchType: "active" }], {
        cancelRefetch: false,
      });
    },
    errorTitle: t("factory-loading.failedToSaveNote"),
  });

  return {
    removeBaleMutation,
    emptyContainerMutation,
    bulkImportMutation,
    finalizeMutation,
    saveNoteMutation,
    canChangeExistingRecords: recordChanges.allowed,
  };
}

function createBulkImportRequest({
  assertCanChange,
  selectedLocationId,
  ignoreProformaRef,
  modeApiRequest,
  orderId,
}: {
  assertCanChange: () => void;
  selectedLocationId: LoadingOrderMutationsInput["selectedLocationId"];
  ignoreProformaRef: LoadingOrderMutationsInput["ignoreProformaRef"];
  modeApiRequest: LoadingOrderMutationsInput["modeApiRequest"];
  orderId: LoadingOrderMutationsInput["orderId"];
}) {
  return async (
    payload:
      | { mode: "articleCode"; items: Array<{ articleCode: string; qty: number }> }
      | { mode: "refNumber"; refNumbers: string[] }
  ) => {
    assertCanChange();
    const body =
      payload.mode === "refNumber"
        ? {
            locationId: parseInt(selectedLocationId),
            refNumbers: payload.refNumbers,
            allowBypassProforma: ignoreProformaRef.current || undefined,
          }
        : {
            locationId: parseInt(selectedLocationId),
            items: payload.items,
            allowBypassProforma: ignoreProformaRef.current || undefined,
          };
    const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/bales/bulk-import`, body);
    return await res.json();
  };
}

/** Some bales came from a dispatch trip whose accounting must be closed first. */
function needsDispatchComparison(error: ClientErrorLike) {
  return (
    error.code === "DISPATCH_CONSOLIDATION_REQUIRED" ||
    Boolean(error.message?.includes("DISPATCH_CONSOLIDATION_REQUIRED"))
  );
}

interface FinalizedLoading {
  nextLoading?: { id: number; remainingBales: number };
  carriedOverProforma?: { name: string };
}

function finalizedMessage(data: FinalizedLoading | null, t: typeof factoryLoadingText) {
  const nextLoading = data?.nextLoading;
  if (nextLoading?.id) {
    return {
      title: t("factory-loading.loadingFinalizedNewLoading"),
      description: t("factory-loading.loadingIsReadyWith", {
        id: String(nextLoading.id),
        remainingBales: String(nextLoading.remainingBales),
      }),
    };
  }
  const carriedOverProforma = data?.carriedOverProforma;
  return {
    title: t("factory-loading.loadingFinalized"),
    description: carriedOverProforma
      ? t("factory-loading.loadingSentForVerification", { name: String(carriedOverProforma.name) })
      : t("factory-loading.loadingHasBeenSent"),
  };
}

interface ImportedBales {
  added: number;
  notFound?: { articleCode: string; requestedQty: number; foundQty: number }[];
  notFoundRefs?: string[];
}

function importedMessage(data: ImportedBales, t: typeof factoryLoadingText) {
  const short = (data.notFound || []).map((n) =>
    t("factory-loading.requestedFound", {
      articleCode: n.articleCode,
      requested: String(n.requestedQty),
      found: String(n.foundQty),
    })
  );
  const missingRefs = data.notFoundRefs || [];
  return {
    title: t("factory-loading.importCompleteBalesAdded", { count: Number(data.added), added: String(data.added) }),
    description:
      short.length > 0
        ? t("factory-loading.short", { notFoundMsgs: String(short.join(", ")) })
        : missingRefs.length > 0
          ? t("factory-loading.notFoundRefs", { refs: missingRefs.join(", ") })
          : undefined,
  };
}
