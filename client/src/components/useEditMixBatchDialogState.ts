// Extracted from ./EditMixBatchDialog.tsx to keep that module under the source-size cap.
import { newMixSource, summarizeMixBatchEdit } from "./editMixBatchSourceEdits";
import { type EditMixBatchDialogProps } from "./editMixBatchSources";
import { useEditMixBatchFormState } from "./useEditMixBatchFormState";
import { useEditMixBatchMutations } from "./useEditMixBatchMutations";

type EditMixBatchFormState = ReturnType<typeof useEditMixBatchFormState>;

/** Add, re-weigh and remove sources; every change discards the previous server review. */
function mixSourceEditHandlers({
  toast,
  addSourceType,
  selectedSourceId,
  weightInput,
  supplierStock,
  existingBatches,
  setSelectedSources,
  setSourceTouched,
  setSourceReview,
  setSelectedSourceId,
  setWeightInput,
}: EditMixBatchFormState) {
  const handleAddSource = () => {
    const result = newMixSource(addSourceType, selectedSourceId, weightInput, supplierStock, existingBatches);
    if (!result) return;
    if ("problem" in result) {
      toast({ ...result.problem, variant: "destructive" });
      return;
    }
    setSelectedSources((prev) => [...prev, result.source]);
    setSourceTouched(true);
    setSourceReview(null);
    setSelectedSourceId("");
    setWeightInput("");
  };

  const handleUpdateSourceWeight = (type: string, sourceId: number, newWeight: string) => {
    const weight = Number(newWeight);
    if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(newWeight) || !Number.isFinite(weight) || weight <= 0) return;
    setSourceTouched(true);
    setSourceReview(null);
    setSelectedSources((prev) =>
      prev.map((s) => {
        if (s.type === type && s.sourceId === sourceId) {
          return { ...s, weightKg: weight, totalCost: weight * s.costPerKg };
        }
        return s;
      })
    );
  };

  // Rates are server-authoritative. Source edits change quantities/identity
  // only; no client-side cost override can silently alter a historical value.
  const handleRemoveSource = (type: string, sourceId: number) => {
    setSourceTouched(true);
    setSourceReview(null);
    setSelectedSources((prev) => prev.filter((s) => !(s.type === type && s.sourceId === sourceId)));
  };

  return { handleAddSource, handleUpdateSourceWeight, handleRemoveSource };
}

export function useEditMixBatchDialogState({
  batch,
  open,
  onOpenChange,
  readOnly: readOnlyProp = false,
  hideCosts = false,
  errorMessage,
}: EditMixBatchDialogProps) {
  const editMixBatchFormState = useEditMixBatchFormState(readOnlyProp || hideCosts, open, batch);
  const {
    toast: _toast,
    recordChanges: _recordChanges,
    setSelectedSources: _setSelectedSources,
    sourceTouched: _sourceTouched,
    setSourceTouched: _setSourceTouched,
    supplierStock: _supplierStock,
    existingBatches: _existingBatches,
    ...formFields
  } = editMixBatchFormState;
  const mutationFields = useEditMixBatchMutations(editMixBatchFormState, batch, onOpenChange);
  const { handleAddSource, handleUpdateSourceWeight, handleRemoveSource } =
    mixSourceEditHandlers(editMixBatchFormState);
  const summary = summarizeMixBatchEdit(batch, formFields.currentSources, formFields.selectedSources);

  return {
    ...formFields,
    ...mutationFields,
    ...summary,
    batch,
    errorMessage,
    handleAddSource,
    handleRemoveSource,
    handleUpdateSourceWeight,
    hideCosts: hideCosts || formFields.costsUnavailable || Boolean(batch && "costVisible" in batch && batch.costVisible === false),
    onOpenChange,
    open,
  };
}
