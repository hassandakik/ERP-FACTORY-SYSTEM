import { lookupReferenceNumber } from "./lookupReferenceNumber";
import { useEffect, useEffectEvent, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import type { ReferenceLookupResult, ReturnToStockResult, SwapResult } from "./types";
import { isGloballyHandledError, readError } from "./useBarcodeLookupScanActions";
import { useBarcodeLookupState } from "./useBarcodeLookupState";
import { useBarcodeLookupActions } from "./useBarcodeLookupActions";
import { useBarcodeSwapPreview } from "./useBarcodeSwapPreview";
import { invalidateBaleCorrectionQueries } from "./invalidateBaleCorrectionQueries";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, barcodelookupText } from "@/i18n/catalog/barcodelookup";
import { doneToast, errorToast } from "@/lib/errorToast";

const requestFailure = (error: unknown) =>
  error instanceof Error ? error.message : barcodelookupText("barcodelookup.requestFailed");

export function useBarcodeLookupModel() {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const successfulReference = useRef<string | null>(null);
  const lookupState = useBarcodeLookupState();
  const {
    searchMode,
    setSearchMode,
    searchValue,
    setSearchValue,
    articleResult,
    setArticleResult,
    referenceResult,
    setReferenceResult,
    showDeleteDialog,
    setShowDeleteDialog,
    showRestoreDeletedDialog,
    setShowRestoreDeletedDialog,
    restoreReason,
    setRestoreReason,
    showChangeProductDialog,
    setShowChangeProductDialog,
    changeProductSearch,
    setChangeProductSearch,
    selectedNewProductId,
    setSelectedNewProductId,
    showReturnToStockDialog,
    setShowReturnToStockDialog,
    showSwapDialog,
    setShowSwapDialog,
    swapRef,
    setSwapRef,
    swapPreview,
    setSwapPreview,
    weightEditBale,
    setWeightEditBale,
    toast,
    recordChanges,
    queryClient,
    modeApiRequest,
    wrapAdminAction,
    AdminDialog,
  } = lookupState;

  const referenceLookup = useMutation({
    mutationFn: async (refNum: string): Promise<ReferenceLookupResult> => {
      const response = await modeApiRequest("GET", `/api/lookup/reference/${encodeURIComponent(refNum)}`);
      if (!response.ok) throw await readError(response, t("barcodelookup.lookupFailed2"));
      return (await response.json()) as ReferenceLookupResult;
    },
    onSuccess: (data, referenceNumber) => {
      successfulReference.current = referenceNumber;
      setReferenceResult(data);
      setArticleResult(null);
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast(errorToast(t("barcodelookup.notFound"), requestFailure(error)));
      successfulReference.current = null;
      setReferenceResult(null);
    },
  });

  const lookupActions = useBarcodeLookupActions(
    {
      modeApiRequest,
      setArticleResult,
      setReferenceResult,
      toast,
      recordChanges,
      showChangeProductDialog,
      changeProductSearch,
      setShowDeleteDialog,
      setSearchValue,
      setShowChangeProductDialog,
      setSelectedNewProductId,
      setChangeProductSearch,
      setShowRestoreDeletedDialog,
      setRestoreReason,
      referenceResult,
      showReturnToStockDialog,
    },
    referenceLookup
  );
  const {
    articleLookup,
    markScanned,
    isAdmin,
    filteredBaleProducts,
    deleteBaleMutation,
    changeProductMutation,
    restoreDeletedMutation,
    isOpenLoading,
    returnToStockOrderInfo,
    orderInfoLoading,
  } = lookupActions;

  const returnToStockMutation = useMutation({
    mutationFn: async (baleId: number): Promise<ReturnToStockResult> => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      // An open V5 loading keeps the physical bale IN_STOCK; detach its active
      // container assignment instead of using the legacy reserved/sold endpoint.
      const endpoint = isOpenLoading ? "release-from-loading" : "return-to-stock";
      const response = await modeApiRequest("POST", `/api/factory/bales/${baleId}/${endpoint}`, {});
      if (!response.ok) throw await readError(response, t("barcodelookup.failedToReturnBale"));
      return (await response.json()) as ReturnToStockResult;
    },
    onSuccess: (data, baleId) => {
      setShowReturnToStockDialog(false);
      invalidateBaleCorrectionQueries(queryClient);
      // Direct factory-bale lookups may have no printed label. Keep the submitted
      // reference, and do not let unsubmitted search input choose the refresh.
      const referenceNumber = referenceResult?.baleInfo?.id === baleId ? successfulReference.current : null;
      if (referenceNumber) referenceLookup.mutate(referenceNumber);
      const invoiceMessage = data.invoiceNumber
        ? ` ${t("barcodelookup.invoiceUpdatedTo", { invoiceNumber: data.invoiceNumber, newGrandTotal: formatNumber(parseFloat(data.newGrandTotal || "0"), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}`
        : "";
      toast(
        doneToast(t("barcodelookup.baleReturnedToStock"), t("barcodelookup.baleRemovedFromOrder", { invoiceMessage }))
      );
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast(errorToast(t("barcodelookup.updateFailed"), requestFailure(error)));
    },
  });

  const swapPreviewActions = useBarcodeSwapPreview({ modeApiRequest, setSwapPreview, toast, swapRef });
  const { swapPreviewMutation } = swapPreviewActions;

  const swapMutation = useMutation({
    mutationFn: async ({
      currentBaleRef,
      replacementBaleRef,
    }: {
      currentBaleRef: string;
      replacementBaleRef: string;
    }): Promise<SwapResult> => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", "/api/factory/bales/swap", { currentBaleRef, replacementBaleRef });
      if (!response.ok) throw await readError(response, t("barcodelookup.swapFailed2"));
      return (await response.json()) as SwapResult;
    },
    onSuccess: (data) => {
      setShowSwapDialog(false);
      setSwapRef("");
      setSwapPreview(null);
      const referenceNumber = lookupReferenceNumber(referenceResult);
      if (referenceNumber) referenceLookup.mutate(referenceNumber);
      const invoiceMessage = data.invoiceNumber
        ? ` ${t("barcodelookup.invoiceUpdatedTo", { invoiceNumber: data.invoiceNumber, newGrandTotal: formatNumber(parseFloat(data.newGrandTotal || "0"), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}`
        : "";
      toast(
        doneToast(
          t("barcodelookup.baleSwapped"),
          t("barcodelookup.inTheOrder", {
            replacedRef: data.replacedRef,
            replacementRef: data.replacementRef,
            invoiceMessage,
          })
        )
      );
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast(errorToast(t("barcodelookup.swapFailed"), requestFailure(error)));
    },
  });

  useEffect(() => {
    const value = searchValue.trim().toUpperCase();
    if (value.startsWith("REF")) setSearchMode("reference");
    else if (value.length > 0) setSearchMode("article");
  }, [searchValue, setSearchMode]);

  const lookupReferenceFromUrl = useEffectEvent((ref: string) => referenceLookup.mutate(ref));
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) {
      setSearchValue(ref);
      setTimeout(() => lookupReferenceFromUrl(ref), 0);
    }
  }, [setSearchValue]);

  const handleSearch = (code = searchValue) => {
    const value = code.trim();
    if (!value) return;
    if (searchMode === "article") articleLookup.mutate(value);
    else referenceLookup.mutate(value);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") handleSearch();
  };

  const formatDate = (dateValue: string | Date | null | undefined) => {
    if (!dateValue) return null;
    return (dateValue instanceof Date ? dateValue : new Date(dateValue)).toLocaleString();
  };

  const formatDateOnly = (dateValue: string | Date | null | undefined) => {
    if (!dateValue) return null;
    return (dateValue instanceof Date ? dateValue : new Date(dateValue)).toLocaleDateString();
  };

  const smartNum = (value: string | number) => {
    const number = parseFloat(String(value));
    if (Number.isNaN(number)) return String(value);
    if (number % 1 === 0) return number.toLocaleString();
    return formatNumber(number, { minimumFractionDigits: 0, maximumFractionDigits: 3 });
  };

  return {
    searchMode,
    setSearchMode,
    searchValue,
    setSearchValue,
    articleResult,
    referenceResult,
    showDeleteDialog,
    setShowDeleteDialog,
    showRestoreDeletedDialog,
    setShowRestoreDeletedDialog,
    restoreReason,
    setRestoreReason,
    showChangeProductDialog,
    setShowChangeProductDialog,
    changeProductSearch,
    setChangeProductSearch,
    selectedNewProductId,
    setSelectedNewProductId,
    showReturnToStockDialog,
    setShowReturnToStockDialog,
    showSwapDialog,
    setShowSwapDialog,
    swapRef,
    setSwapRef,
    swapPreview,
    setSwapPreview,
    weightEditBale,
    setWeightEditBale,
    AdminDialog,
    wrapAdminAction,
    referenceLookup,
    articleLookup,
    markScanned,
    isAdmin,
    canChangeExistingRecords: recordChanges.allowed,
    filteredBaleProducts,
    deleteBaleMutation,
    changeProductMutation,
    restoreDeletedMutation,
    returnToStockOrderInfo,
    orderInfoLoading,
    returnToStockMutation,
    swapPreviewMutation,
    swapMutation,
    handleSearch,
    handleKeyDown,
    formatDate,
    formatDateOnly,
    smartNum,
    isLoading: referenceLookup.isPending || articleLookup.isPending,
  };
}
