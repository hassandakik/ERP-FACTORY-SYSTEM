// Extracted from ./EditMixBatchDialog.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/formatNumber";
import { recordedMixBatchCost, summarizeRecordedMixSources } from "@/lib/recordedMixBatchCost";
import { type EditMixBatchDialogProps } from "./editMixBatchSources";
import { useEditMixBatchDialogStatePart1 } from "./useEditMixBatchDialogStatePart1";
import { useEditMixBatchDialogStatePart2 } from "./useEditMixBatchDialogStatePart2";

export function useEditMixBatchDialogState({
  batch,
  open,
  onOpenChange,
  readOnly: readOnlyProp = false,
  hideCosts = false,
  errorMessage,
}: EditMixBatchDialogProps) {
  const step1Result = useEditMixBatchDialogStatePart1(readOnlyProp, open, batch);
  const {
    toast,
    recordChanges,
    readOnly,
    selectedSources,
    setSelectedSources,
    addSourceType,
    setAddSourceType,
    selectedSourceId,
    setSelectedSourceId,
    weightInput,
    setWeightInput,
    batchName,
    setBatchName,
    notes,
    setNotes,
    batchDate,
    setBatchDate,
    sourceTouched,
    setSourceTouched,
    sourceEditReason,
    setSourceEditReason,
    sourceReview,
    setSourceReview,
    supplierStock,
    existingBatches,
    currentSources,
    sourcesLoading,
    sourcesError,
  } = step1Result;

  const step2Result = useEditMixBatchDialogStatePart2(
    {
      supplierStock,
      selectedSources,
      existingBatches,
      sourceTouched,
      currentSources,
      sourceEditReason,
      batchDate,
      setSourceReview,
      toast,
      recordChanges,
      sourceReview,
      batchName,
      notes,
      setSelectedSourceId,
      addSourceType,
      setWeightInput,
    },
    batch,
    onOpenChange
  );
  const {
    availableSuppliers,
    availableBatchesForSource,
    sourcesChanged,
    previewMutation,
    saveMutation,
    handleSourceIdChange,
  } = step2Result;

  const handleAddSource = () => {
    if (!selectedSourceId || !weightInput) {
      toast({
        title: "Missing information",
        description: "Please select a source and enter weight",
        variant: "destructive",
      });
      return;
    }
    const weight = parseFloat(weightInput);
    if (isNaN(weight) || weight <= 0) {
      toast({
        title: "Invalid weight",
        description: "Please enter a valid weight greater than 0",
        variant: "destructive",
      });
      return;
    }

    if (addSourceType === "supplier") {
      const stock = supplierStock?.find((s) => s.supplierId?.toString() === selectedSourceId);
      if (!stock || !stock.supplierId) return;
      const available = parseFloat(stock.remainingKg);
      if (weight > available + 0.001) {
        toast({
          title: "Insufficient raw stock",
          description: "This edit would make raw-material inventory negative.",
          variant: "destructive",
        });
        return;
      }
      // Current locked USD rate is advisory until the server confirms the review.
      const costPerKg = parseFloat(stock.costPerKgUsd || stock.costPerKg || "0");
      setSelectedSources((prev) => [
        ...prev,
        {
          type: "supplier",
          sourceId: stock.supplierId!,
          label: stock.supplierName,
          weightKg: weight,
          costPerKg,
          totalCost: weight * costPerKg,
          availableKg: available,
        },
      ]);
    } else {
      const b = existingBatches?.find((b) => b.id.toString() === selectedSourceId);
      if (!b) return;
      const available = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
      if (weight > available + 0.001) {
        toast({
          title: "Exceeds available",
          description: `Only ${formatNumber(available)} kg available in this batch`,
          variant: "destructive",
        });
        return;
      }
      const costPerKg = parseFloat(b.costPerKg);
      setSelectedSources((prev) => [
        ...prev,
        {
          type: "batch",
          sourceId: b.id,
          label: b.name || b.batchCode,
          weightKg: weight,
          costPerKg,
          totalCost: weight * costPerKg,
          availableKg: available,
        },
      ]);
    }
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

  // Two intentionally separate values:
  // 1. Recorded historical: authoritative saved batch cost, independent of today's rates.
  // 2. Prospective edit: the current supplier-rate estimate used by the edit UI.
  const recordedBatchCost = recordedMixBatchCost({
    totalWeightKg: batch?.totalWeightKg,
    totalCost: batch?.totalCost,
    costPerKg: batch?.costPerKg,
  });
  const recordedSourceCost = summarizeRecordedMixSources(currentSources ?? []);
  const savedSourceDifference = Math.abs(recordedSourceCost.totalCost - recordedBatchCost.totalCost);
  const totalWeight = selectedSources.reduce((s, x) => s + x.weightKg, 0);
  const totalCost = selectedSources.reduce((s, x) => s + x.totalCost, 0);
  const blendedCostPerKg = totalWeight > 0 ? totalCost / totalWeight : 0;
  const originalSupplierRates = new Map<number, number>();
  const supplierRecorded = new Map<number, { weightKg: number; totalCost: number }>();
  for (const source of currentSources ?? []) {
    if (source.supplierId == null || source.sourceBatchId != null) continue;
    const existing = supplierRecorded.get(source.supplierId) ?? { weightKg: 0, totalCost: 0 };
    existing.weightKg += Number(source.weightKg) || 0;
    existing.totalCost += Number(source.totalCost) || 0;
    supplierRecorded.set(source.supplierId, existing);
  }
  for (const [supplierId, values] of supplierRecorded) {
    if (values.weightKg > 0) originalSupplierRates.set(supplierId, values.totalCost / values.weightKg);
  }
  const historicalSourcesLocked = batch?.status === "COMPLETED" || batch?.status === "CLOSED";
  const hasMissingCurrentRates =
    !historicalSourcesLocked &&
    selectedSources.some(
      (source) => source.type === "supplier" && (!Number.isFinite(source.costPerKg) || source.costPerKg <= 0)
    );
  const currentUsedKg = batch ? parseFloat(batch.usedKg || "0") : 0;
  // Warn if clearly below used (>1 kg gap). Backend enforces the strict check.
  const belowUsed = totalWeight < currentUsedKg - 1;
  return {
    addSourceType,
    availableBatchesForSource,
    availableSuppliers,
    batch,
    batchDate,
    batchName,
    belowUsed,
    blendedCostPerKg,
    currentSources,
    currentUsedKg,
    errorMessage,
    handleAddSource,
    handleRemoveSource,
    handleSourceIdChange,
    handleUpdateSourceWeight,
    hasMissingCurrentRates,
    hideCosts,
    historicalSourcesLocked,
    notes,
    onOpenChange,
    open,
    originalSupplierRates,
    previewMutation,
    readOnly,
    recordedBatchCost,
    saveMutation,
    savedSourceDifference,
    selectedSourceId,
    selectedSources,
    setAddSourceType,
    setBatchDate,
    setBatchName,
    setNotes,
    setSelectedSourceId,
    setSourceEditReason,
    setSourceReview,
    setWeightInput,
    sourceEditReason,
    sourceReview,
    sourcesChanged,
    sourcesError,
    sourcesLoading,
    totalCost,
    totalWeight,
    weightInput,
  };
}
