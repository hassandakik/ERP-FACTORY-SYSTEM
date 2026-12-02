// Extracted from ./useBarcodeLookupModel.tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReferenceLookupResult, ReturnToStockOrderInfo } from "./types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { useBarcodeLookupUiState } from "./useBarcodeLookupUiState";
import type { useBarcodeLookupApi } from "./useBarcodeLookupApi";
import { readError } from "./useBarcodeLookupScanActions";
import { invalidateBaleCorrectionQueries } from "./invalidateBaleCorrectionQueries";

export function useBarcodeLookupBaleCorrections(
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
  }: Pick<
    ReturnType<typeof useBarcodeLookupUiState>,
    | "recordChanges"
    | "setShowChangeProductDialog"
    | "setSelectedNewProductId"
    | "setChangeProductSearch"
    | "toast"
    | "setShowRestoreDeletedDialog"
    | "setRestoreReason"
    | "referenceResult"
    | "showReturnToStockDialog"
  > &
    Pick<ReturnType<typeof useBarcodeLookupApi>, "modeApiRequest">,
  referenceLookup: UseMutationResult<ReferenceLookupResult, unknown, string, unknown>
) {
  const queryClient = useQueryClient();
  const changeProductMutation = useMutation({
    mutationFn: async ({ refNum, newProductId }: { refNum: string; newProductId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest(
        "PATCH",
        `/api/lookup/reference/${encodeURIComponent(refNum)}/change-product`,
        { newProductId }
      );
      if (!response.ok) throw await readError(response, "Failed to change product");
      return response.json();
    },
    onSuccess: (_data, { refNum }) => {
      invalidateBaleCorrectionQueries(queryClient);
      setShowChangeProductDialog(false);
      setSelectedNewProductId(null);
      setChangeProductSearch("");
      referenceLookup.mutate(refNum);
      toast({ title: "Updated", description: "Bale product changed successfully." });
    },
    onError: (error: Error) => {
      toast({
        title: "Update failed",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    },
  });

  const restoreDeletedMutation = useMutation({
    mutationFn: async ({ baleId, reason }: { baleId: number; reason: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      let response = await modeApiRequest("POST", `/api/factory/bales/${baleId}/restore-to-stock`, {
        reason,
      });
      if (response.status === 409) {
        const body = (await response.clone().json()) as { code?: string };
        if (body.code === "BALE_LEGACY_STATUS_RESTORE") {
          // Old deletions without a physical ERP debit keep their original,
          // no-extra-stock-movement path.
          response = await modeApiRequest("PATCH", `/api/factory/bales/${baleId}/status`, {
            status: "IN_STOCK",
          });
          if (!response.ok) throw await readError(response, "Failed to return bale to stock");
          return { legacy: true };
        }
      }
      if (!response.ok) throw await readError(response, "Failed to restore bale and stock");
      return { legacy: false };
    },
    onSuccess: (result) => {
      setShowRestoreDeletedDialog(false);
      setRestoreReason("");
      const referenceNumber = referenceResult?.labelPrint?.referenceNumber;
      if (referenceNumber) referenceLookup.mutate(referenceNumber);
      toast({
        title: "Restored to Stock",
        description: result.legacy
          ? "Legacy deleted bale restored. ERP stock quantity was already present and was not added twice."
          : "Bale and original ERP stock quantity restored. The original removal remains in the audit history.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Restore failed",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    },
  });

  const isOpenLoading = ["DRAFT", "LOADING"].includes(referenceResult?.loadedOnOrder?.status ?? "");
  const returnableBaleId = (() => {
    const status = referenceResult?.baleInfo?.status;
    return (isOpenLoading || status === "RESERVED_FOR_ORDER" || status === "RESERVED" || status === "SOLD") &&
      showReturnToStockDialog
      ? referenceResult?.baleInfo?.id
      : null;
  })();

  const { data: returnToStockOrderInfo, isLoading: orderInfoLoading } = useQuery<ReturnToStockOrderInfo | null>({
    queryKey: ["/api/factory/bales", returnableBaleId, "order-info"],
    queryFn: async () => {
      const response = await modeApiRequest("GET", `/api/factory/bales/${returnableBaleId}/order-info`);
      if (!response.ok) return null;
      return (await response.json()) as ReturnToStockOrderInfo;
    },
    enabled: !!returnableBaleId,
  });
  return { changeProductMutation, restoreDeletedMutation, isOpenLoading, returnToStockOrderInfo, orderInfoLoading };
}
