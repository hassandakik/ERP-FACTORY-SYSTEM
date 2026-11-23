// Extracted from ./useBarcodeLookupModel.tsx
import type { ReferenceLookupResult } from "./types";
import { useBarcodeLookupModelPart3 } from "./useBarcodeLookupModelPart3";
import { useBarcodeLookupModelPart4 } from "./useBarcodeLookupModelPart4";
import type { UseMutationResult } from "@tanstack/react-query";
import type { useBarcodeLookupModelPart5 } from "./useBarcodeLookupModelPart5";

export function useBarcodeLookupModelPart6(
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
    ReturnType<typeof useBarcodeLookupModelPart5>,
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
  const step3Result = useBarcodeLookupModelPart3({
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
  const { articleLookup, markScanned, isAdmin, filteredBaleProducts, deleteBaleMutation } = step3Result;

  const step4Result = useBarcodeLookupModelPart4(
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
    step4Result;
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
