import type { SelectedSupplierCorrectionPlan } from "./closureFinalHelpers";
import type { CanonicalContainer, BatchInfo, BatchCorrection } from "./types";
import type { SourceInfo, ReplaySourceRow } from "./typesTypes";

export function indexBlockedBatches(
  plan: SelectedSupplierCorrectionPlan,
  optionBlockedReasons: Map<number, string>,
  batchInfoMap: Map<number, BatchInfo>
) {
  const blockedByBatchId = new Map<number, { batchId: number; batchCode: string; reasons: Set<string> }>();
  for (const blocked of plan.blockedBatches) {
    if (!plan.closureBatchIds.has(blocked.batchId)) continue;
    blockedByBatchId.set(blocked.batchId, {
      batchId: blocked.batchId,
      batchCode: blocked.batchCode,
      reasons: new Set(blocked.reasons),
    });
  }
  for (const [batchId, reason] of optionBlockedReasons) {
    const batch = batchInfoMap.get(batchId);
    const existing = blockedByBatchId.get(batchId);
    if (existing) {
      existing.reasons.add(reason);
    } else {
      blockedByBatchId.set(batchId, {
        batchId,
        batchCode: batch?.batchCode ?? `BATCH-${batchId}`,
        reasons: new Set([reason]),
      });
    }
  }
  return blockedByBatchId;
}

export function expandDependencies(
  sourceInfos: SourceInfo[],
  optionBlockedReasons: Map<number, string>,
  plan: SelectedSupplierCorrectionPlan
) {
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const source of sourceInfos) {
      if (
        source.pricingBasis === "BATCH" &&
        source.sourceBatchId != null &&
        optionBlockedReasons.has(source.sourceBatchId) &&
        plan.closureBatchIds.has(source.batchId) &&
        !optionBlockedReasons.has(source.batchId)
      ) {
        optionBlockedReasons.set(source.batchId, "UPSTREAM_COMPLETED_BATCH_EXCLUDED");
        expanded = true;
      }
    }
  }
}

export function addCompletedBatch(
  batch: BatchInfo | undefined,
  optionBlockedReasons: Map<number, string>,
  correction: BatchCorrection
) {
  if (batch && ["COMPLETED", "CLOSED"].includes(batch.status)) {
    optionBlockedReasons.set(correction.batchId, "COMPLETED_BATCH_REQUIRES_INCLUDE_COMPLETED");
  }
}

export function indexContainerRates(canonicals: CanonicalContainer[]) {
  const canonicalRateByContainer = new Map<number, number>();
  const canonicalTotalUsdByContainer = new Map<number, number>();
  for (const canonical of canonicals) {
    if (canonical.fxUnresolved) continue;
    canonicalRateByContainer.set(canonical.universe.container.id, canonical.canonicalCostPerKgUsd);
    canonicalTotalUsdByContainer.set(canonical.universe.container.id, canonical.canonicalTotalUsd);
  }
  return { canonicalRateByContainer, canonicalTotalUsdByContainer };
}

export function indexExpectedRates(sourceInfos: SourceInfo[], previewSourceById: Map<number, ReplaySourceRow>) {
  const expectedRates = new Map<string, number>();
  for (const source of sourceInfos) {
    if (source.pricingBasis !== "SUPPLIER_LOCKED_RATE" || source.supplierId == null) continue;
    const previewSource = previewSourceById.get(source.sourceId);
    expectedRates.set(
      `${source.supplierId}:${source.batchId}`,
      previewSource?.expectedHistoricalCostPerKg ?? source.storedCostPerKg
    );
  }
  return expectedRates;
}
