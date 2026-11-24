// Extracted from ./useBarcodeLookupModel.tsx
import type { ReferenceLookupResult } from "./types";
import { useBarcodeLookupScanActions } from "./useBarcodeLookupScanActions";
import { useBarcodeLookupBaleCorrections } from "./useBarcodeLookupBaleCorrections";
import type { UseMutationResult } from "@tanstack/react-query";
import type { useBarcodeLookupState } from "./useBarcodeLookupState";

export function useBarcodeLookupActions(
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
  }: Pick<
    ReturnType<typeof useBarcodeLookupState>,
    | "modeApiRequest"
    | "setArticleResult"
    | "setReferenceResult"
    | "toast"
    | "recordChanges"
    | "showChangeProductDialog"
    | "changeProductSearch"
    | "setShowDeleteDialog"
    | "setSearchValue"
    | "setShowChangeProductDialog"
    | "setSelectedNewProductId"
    | "setChangeProductSearch"
    | "setShowRestoreDeletedDialog"
    | "setRestoreReason"
    | "referenceResult"
    | "showReturnToStockDialog"
  >,
  referenceLookup: UseMutationResult<ReferenceLookupResult, unknown, string, unknown>
) {
  const scanActions = useBarcodeLookupScanActions({
    modeApiRequest,
    setArticleResult,
    setReferenceResult,
    toast,
    recordChanges,
    showChangeProductDialog,
    changeProductSearch,
    setShowDeleteDialog,
    setSearchValue,
  });
  const { articleLookup, markScanned, isAdmin, filteredBaleProducts, deleteBaleMutation } = scanActions;

  const baleCorrections = useBarcodeLookupBaleCorrections(
    {
      recordChanges,
      setShowChangeProductDialog,
      setSelectedNewProductId,
      setChangeProductSearch,
      toast,
      setShowRestoreDeletedDialog,
      setRestoreReason,
      referenceResult,
      showReturnToStockDialog,
      modeApiRequest,
    },
    referenceLookup
  );
  const { changeProductMutation, restoreDeletedMutation, isOpenLoading, returnToStockOrderInfo, orderInfoLoading } =
    baleCorrections;
  return {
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
  };
}
