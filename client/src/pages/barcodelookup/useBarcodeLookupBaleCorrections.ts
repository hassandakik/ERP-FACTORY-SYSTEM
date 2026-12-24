// Extracted from ./useBarcodeLookupModel.tsx
import { lookupReferenceNumber } from "./lookupReferenceNumber";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReferenceLookupResult, ReturnToStockOrderInfo, LegacyMissingBaleReconstruction } from "./types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { useBarcodeLookupUiState } from "./useBarcodeLookupUiState";
import type { useBarcodeLookupApi } from "./useBarcodeLookupApi";
import { readError } from "./useBarcodeLookupScanActions";
import { invalidateBaleCorrectionQueries } from "./invalidateBaleCorrectionQueries";
import { API } from "@/lib/api/endpoints";

interface RestoreRequest {
  baleId: number;
  reason: string;
  recoverRecordOnly?: boolean;
  legacyReconstruction?: LegacyMissingBaleReconstruction;
}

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
    mutationFn: async ({ baleId, reason, recoverRecordOnly, legacyReconstruction }: RestoreRequest) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", `/api/factory/bales/${baleId}/restore-to-stock`, {
        reason,
        ...(recoverRecordOnly ? { recoverRecordOnly: true } : {}),
        ...(legacyReconstruction ? { legacyReconstruction } : {}),
      });
      if (!response.ok) throw await readError(response, "Failed to restore bale and stock");
      const result = (await response.json()) as { legacy?: boolean; outcome?: string };
      return { legacy: result.legacy === true, recovered: result.outcome === "recovered" };
    },
    onSuccess: (result) => {
      invalidateBaleCorrectionQueries(queryClient);
      setShowRestoreDeletedDialog(false);
      setRestoreReason("");
      const referenceNumber = lookupReferenceNumber(referenceResult);
      if (referenceNumber) referenceLookup.mutate(referenceNumber);
      toast({
        title: result.recovered ? "Deleted Record Recovered" : "Restored to Stock",
        description: result.recovered
          ? "Deleted bale record recovered. No stock or accounting quantities were changed. Review before restoring to stock."
          : result.legacy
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
    queryKey: [API.factory.bales.path, returnableBaleId, "order-info"],
    queryFn: async () => {
      const response = await modeApiRequest("GET", `/api/factory/bales/${returnableBaleId}/order-info`);
      if (!response.ok) throw await readError(response, "Request failed");
      return (await response.json()) as ReturnToStockOrderInfo;
    },
    enabled: !!returnableBaleId,
  });
  return { changeProductMutation, restoreDeletedMutation, isOpenLoading, returnToStockOrderInfo, orderInfoLoading };
}
