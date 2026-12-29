// Extracted from ./useEditMixBatchDialogState.ts
import { defined } from "@shared/defined";
import { type EditMixBatchDialogProps, hasChangedSourceWeights, type SourceEditReview } from "./editMixBatchSources";
import type { useEditMixBatchFormState } from "./useEditMixBatchFormState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, mixbatchesText } from "@/i18n/catalog/mixbatches";
import { useSaveAction } from "@/hooks/use-save-action";
import { refreshGroups, refreshLists } from "@/lib/refreshGroups";

export function useEditMixBatchMutations(
  {
    supplierStock,
    selectedSources,
    existingBatches,
    sourceTouched,
    currentSources,
    sourceEditReason,
    batchDate,
    setSourceReview,
    recordChanges,
    sourceReview,
    batchName,
    notes,
    setSelectedSourceId,
    addSourceType,
    setWeightInput,
  }: Pick<
    ReturnType<typeof useEditMixBatchFormState>,
    | "supplierStock"
    | "selectedSources"
    | "existingBatches"
    | "sourceTouched"
    | "currentSources"
    | "sourceEditReason"
    | "batchDate"
    | "setSourceReview"
    | "recordChanges"
    | "sourceReview"
    | "batchName"
    | "notes"
    | "setSelectedSourceId"
    | "addSourceType"
    | "setWeightInput"
  >,
  batch: EditMixBatchDialogProps["batch"],
  onOpenChange: EditMixBatchDialogProps["onOpenChange"]
) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const availableSuppliers = supplierStock?.filter(
    (s) =>
      s.supplierId !== null && !selectedSources.some((sel) => sel.type === "supplier" && sel.sourceId === s.supplierId)
  );

  const availableBatchesForSource = existingBatches?.filter((b) => {
    if (b.id === batch?.id) return false; // can't use self as source
    const remaining = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
    return (
      remaining > 0.001 &&
      (b.status === "ACTIVE" || b.status === "OPEN" || b.status === "CARRY_FORWARD") &&
      !selectedSources.some((sel) => sel.type === "batch" && sel.sourceId === b.id)
    );
  });

  const sourcesChanged = sourceTouched && hasChangedSourceWeights(selectedSources, currentSources);

  // Never submit supplier or upstream cost/kg from the browser: the server
  // resolves all rates and quantities again during its atomic source edit.
  const sourcePayload = () => ({
    supplierSources: selectedSources
      .filter((s) => s.type === "supplier")
      .map((s) => ({ supplierId: s.sourceId, weightKg: s.weightKg.toString() })),
    batchSources: selectedSources
      .filter((s) => s.type === "batch")
      .map((s) => ({ sourceBatchId: s.sourceId, weightKg: s.weightKg.toString() })),
  });

  const previewMutation = useSaveAction<SourceEditReview>({
    mutationFn: async () => {
      if (!batch || !sourcesChanged) throw new Error(mixbatchesText("mixbatches.noSourceChangesTo"));
      const res = await fetch(`/api/factory/mix-batches/${batch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...sourcePayload(),
          sourceEditReason,
          batchDate: batchDate || null,
          sourceEditPreview: true,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || mixbatchesText("mixbatches.couldNotReviewMix"));
      return result;
    },
    onSaved: (review) => setSourceReview(review),
    errorTitle: t("mixbatches.reviewFailed"),
    onFailed: () => setSourceReview(null),
  });

  const saveMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (sourcesChanged && (!sourceReview?.allowed || !sourceReview.reviewHash)) {
        throw new Error(mixbatchesText("mixbatches.reviewAndApproveThe"));
      }
      const res = await fetch(`/api/factory/mix-batches/${defined(batch, "mix batch").id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: batchName.trim(),
          notes: notes.trim(),
          batchDate: batchDate || null,
          ...(sourcesChanged
            ? {
                ...sourcePayload(),
                sourceEditReason,
                sourceEditReviewHash: sourceReview?.reviewHash,
                confirmSourceEdit: true,
              }
            : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || mixbatchesText("mixbatches.updateFailed"));
      }
      return res.json();
    },
    invalidate: [...refreshGroups.mixesAndRawStock, [API.factory.mixBatches.path, batch?.id, "sources"]],
    success: { title: t("mixbatches.batchUpdated"), description: t("mixbatches.savedRecordedCosts") },
    onSaved: () => {
      setSourceReview(null);
      onOpenChange(false);
    },
    errorTitle: t("mixbatches.editRejected"),
    onFailed: () => {
      setSourceReview(null);
      refreshLists(refreshGroups.mixesAndRawStock);
    },
  });

  const handleSourceIdChange = (id: string) => {
    setSelectedSourceId(id);
    if (addSourceType === "supplier") {
      const stock = supplierStock?.find((s) => s.supplierId?.toString() === id);
      if (stock) {
        // Only prefill if remaining is positive; leave blank for over-use scenarios
        const rem = parseFloat(stock.remainingKg);
        setWeightInput(rem > 0 ? stock.remainingKg : "");
      }
    } else {
      const b = existingBatches?.find((b) => b.id.toString() === id);
      if (b) {
        const remaining = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
        setWeightInput(remaining > 0 ? remaining.toFixed(3) : "");
      }
    }
  };
  return {
    availableSuppliers,
    availableBatchesForSource,
    sourcesChanged,
    previewMutation,
    saveMutation,
    handleSourceIdChange,
  };
}
