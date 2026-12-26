/**
 * Order-maintenance mutations for the factory container loading scan model:
 * bale removal, emptying the container, Excel bulk import, finalize, and the
 * loading note. Extracted verbatim from useFactoryContainerLoadingScanModel;
 * the hooks run in the same order at the same call site.
 */
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useMutation } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { queryClient, keyStartsWith } from "@/lib/queryClient";
import type { LoadingOrderMutationsInput } from "./useLoadingOrderMutationsTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
export type { LoadingOrderMutationsInput } from "./useLoadingOrderMutationsTypes";

export function useLoadingOrderMutations({
  orderId,
  selectedLocationId,
  capacityProformaId,
  modeApiRequest,
  toast,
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
  const removeBaleMutation = useMutation({
    mutationFn: async (baleId: number) => {
      assertCanChange();
      await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/bales/${baleId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries(
        { queryKey: [API.factory.customerOrders.path, orderId], exact: true, refetchType: "active" },
        { cancelRefetch: false }
      );
      void queryClient.invalidateQueries({
        queryKey: [API.factory.customerOrders.path, orderId, "bale-removals"],
      });
      refreshSharedLoadingQueues();
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/bale-stock-count"],
        refetchType: "active",
      });
      if (capacityProformaId) {
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/customer-proformas/capacity", capacityProformaId],
          refetchType: "active",
        });
      }
      setBaleToDelete(null);
      toast({ title: t("factory-loading.baleRemoved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.removeFailed") }),
  });

  const emptyContainerMutation = useMutation({
    mutationFn: async () => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/bales/empty`, {});
      return (await res.json()) as { removed: number };
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries(
        { queryKey: [API.factory.customerOrders.path, orderId], exact: true, refetchType: "active" },
        { cancelRefetch: false }
      );
      void queryClient.invalidateQueries({
        queryKey: [API.factory.customerOrders.path, orderId, "bale-removals"],
      });
      refreshSharedLoadingQueues();
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/bale-stock-count"],
        refetchType: "active",
      });
      if (capacityProformaId) {
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/customer-proformas/capacity", capacityProformaId],
          refetchType: "active",
        });
      }

      setShowEmptyContainerConfirm(false);
      setLastScannedRef(null);
      setShowLastScannedPopup(false);
      setPendingBypassBaleRef(null);
      setPendingBypassOverloadRef(null);
      setExpandedGroups(new Set());
      setScanCode("");

      toast({
        title: tr("containerEmptied"),
        description: data.removed === 1 ? tr("oneBaleReturned") : tr("manyBalesReturned", { count: data.removed }),
      });
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    onError: saveErrorToast(toast, { title: tr("couldNotEmptyContainer") }),
  });

  const bulkImportMutation = useMutation({
    mutationFn: createBulkImportRequest({
      assertCanChange,
      selectedLocationId,
      ignoreProformaRef,
      modeApiRequest,
      orderId,
    }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries(
        { queryKey: [API.factory.customerOrders.path, orderId], exact: true, refetchType: "active" },
        { cancelRefetch: false }
      );
      refreshSharedLoadingQueues();
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/bale-stock-count"],
        refetchType: "active",
      });
      if (capacityProformaId) {
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/customer-proformas/capacity", capacityProformaId],
          refetchType: "active",
        });
      }
      setShowImportDialog(false);
      setImportPreview([]);
      setImportRefNumbers([]);
      const notFoundMsgs = (data.notFound || []).map(
        (n: { articleCode: string; requestedQty: number; foundQty: number }) =>
          t("factory-loading.requestedFound", {
            articleCode: n.articleCode,
            requested: String(n.requestedQty),
            found: String(n.foundQty),
          })
      );
      const notFoundRefMsgs =
        (data.notFoundRefs || []).length > 0
          ? t("factory-loading.notFoundRefs", { refs: (data.notFoundRefs as string[]).join(", ") })
          : undefined;
      toast({
        title: t("factory-loading.importCompleteBalesAdded", { count: Number(data.added), added: String(data.added) }),
        description:
          notFoundMsgs.length > 0
            ? t("factory-loading.short", { notFoundMsgs: String(notFoundMsgs.join(", ")) })
            : notFoundRefMsgs,
      });
      setTimeout(() => scannerRef.current?.focus(), 100);
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.importFailed") }),
  });

  const finalizeMutation = useMutation({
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
    onSuccess: (data) => {
      void queryClient.invalidateQueries(
        { predicate: keyStartsWith(API.factory.customerOrders.path), refetchType: "active" },
        { cancelRefetch: false }
      );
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
        toast({
          title: t("factory-loading.loadingFinalizedNewLoading"),
          description: t("factory-loading.loadingIsReadyWith", {
            id: String(nextLoading.id),
            remainingBales: String(nextLoading.remainingBales),
          }),
        });
        navigate(`/factory/sales/loading/new?orderId=${nextLoading.id}`);
        return;
      }
      const carriedOverProforma = data?.carriedOverProforma;
      toast({
        title: t("factory-loading.loadingFinalized"),
        description: carriedOverProforma
          ? t("factory-loading.loadingSentForVerification", { name: String(carriedOverProforma.name) })
          : t("factory-loading.loadingHasBeenSent"),
      });
      setShowFinalizeDialog(false);
      navigate("/factory/invoicing?tab=invoices");
    },
    onError: (error: Error) => {
      if (
        orderId &&
        ((error as Error & { code?: string }).code === "DISPATCH_CONSOLIDATION_REQUIRED" ||
          error.message.includes("DISPATCH_CONSOLIDATION_REQUIRED"))
      ) {
        setShowFinalizeDialog(false);
        toast({
          title: t("factory-loading.continueInDispatchComparison"),
          description: t("factory-loading.closeAndPostAll"),
        });
        navigate(`/factory/sales/loading/dispatch/${orderId}/compare`);
        return;
      }
      if ((error as Error & { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: t("factory-loading.finalizeFailed"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const saveNoteMutation = useMutation({
    mutationFn: async (note: string) => {
      assertCanChange();
      await modeApiRequest("PATCH", `/api/factory/customer-orders/${orderId}/loading-note`, { note });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries(
        { predicate: keyStartsWith(API.factory.customerOrders.path), refetchType: "active" },
        { cancelRefetch: false }
      );
      toast({ title: t("factory-loading.noteSaved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToSaveNote") }),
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
