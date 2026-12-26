// Extracted from ./useEditMixBatchDialogState.ts
import type { FactoryMixBatch } from "@shared/schema";
import { formatNumber } from "@/lib/formatNumber";
import { recordedMixBatchCost, summarizeRecordedMixSources } from "@/lib/recordedMixBatchCost";
import type {
  EditableMixBatch,
  SourceSelection,
  SourceType,
  StoredMixBatchSource,
  SupplierRawStock,
} from "./editMixBatchSources";
import { mixbatchesText } from "@/i18n/catalog/mixbatches";

export interface SourceEditProblem {
  title: string;
  description: string;
}

/** A new source row, or the problem to toast; `null` when the picked source no longer exists. */
export type NewMixSourceResult = { source: SourceSelection } | { problem: SourceEditProblem } | null;

function newSupplierSource(
  weight: number,
  selectedSourceId: string,
  supplierStock: SupplierRawStock[] | undefined
): NewMixSourceResult {
  const stock = supplierStock?.find((s) => s.supplierId?.toString() === selectedSourceId);
  if (!stock || !stock.supplierId) return null;
  const available = parseFloat(stock.remainingKg);
  if (weight > available + 0.001) {
    return {
      problem: {
        title: mixbatchesText("mixbatches.insufficientRawStock"),
        description: mixbatchesText("mixbatches.thisEditWouldMake"),
      },
    };
  }
  // Current locked USD rate is advisory until the server confirms the review.
  const costPerKg = parseFloat(stock.costPerKgUsd || stock.costPerKg || "0");
  return {
    source: {
      type: "supplier",
      sourceId: stock.supplierId,
      label: stock.supplierName,
      weightKg: weight,
      costPerKg,
      totalCost: weight * costPerKg,
      availableKg: available,
    },
  };
}

function newBatchSource(
  weight: number,
  selectedSourceId: string,
  existingBatches: FactoryMixBatch[] | undefined
): NewMixSourceResult {
  const b = existingBatches?.find((b) => b.id.toString() === selectedSourceId);
  if (!b) return null;
  const available = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
  if (weight > available + 0.001) {
    return {
      problem: {
        title: mixbatchesText("mixbatches.exceedsAvailable"),
        description: mixbatchesText("mixbatches.onlyKgAvailableIn", { available: formatNumber(available) }),
      },
    };
  }
  const costPerKg = parseFloat(b.costPerKg);
  return {
    source: {
      type: "batch",
      sourceId: b.id,
      label: b.name || b.batchCode,
      weightKg: weight,
      costPerKg,
      totalCost: weight * costPerKg,
      availableKg: available,
    },
  };
}

/** Validate the picked source and weight and build the row to add; never more than is available. */
export function newMixSource(
  addSourceType: SourceType,
  selectedSourceId: string,
  weightInput: string,
  supplierStock: SupplierRawStock[] | undefined,
  existingBatches: FactoryMixBatch[] | undefined
): NewMixSourceResult {
  if (!selectedSourceId || !weightInput) {
    return {
      problem: {
        title: mixbatchesText("mixbatches.missingInformation"),
        description: mixbatchesText("mixbatches.pleaseSelectASource"),
      },
    };
  }
  const weight = parseFloat(weightInput);
  if (isNaN(weight) || weight <= 0) {
    return {
      problem: {
        title: mixbatchesText("mixbatches.invalidWeight"),
        description: mixbatchesText("mixbatches.pleaseEnterAValid"),
      },
    };
  }
  return addSourceType === "supplier"
    ? newSupplierSource(weight, selectedSourceId, supplierStock)
    : newBatchSource(weight, selectedSourceId, existingBatches);
}

/** Recorded USD rate per supplier from the batch's saved supplier (non-batch) sources. */
function recordedSupplierRates(currentSources: StoredMixBatchSource[] | undefined): Map<number, number> {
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
  return originalSupplierRates;
}

/**
 * Two intentionally separate values:
 * 1. Recorded historical: authoritative saved batch cost, independent of today's rates.
 * 2. Prospective edit: the current supplier-rate estimate used by the edit UI.
 */
export function summarizeMixBatchEdit(
  batch: EditableMixBatch | null,
  currentSources: StoredMixBatchSource[] | undefined,
  selectedSources: SourceSelection[]
) {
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
  const originalSupplierRates = recordedSupplierRates(currentSources);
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
    recordedBatchCost,
    savedSourceDifference,
    totalWeight,
    totalCost,
    blendedCostPerKg,
    originalSupplierRates,
    historicalSourcesLocked,
    hasMissingCurrentRates,
    currentUsedKg,
    belowUsed,
  };
}
