// Extracted from ./selectedScope.ts
import { computeCanonicalCosts, loadContainerUniverse } from "./read-model";
import { buildSelectedSupplierCorrectionPlan } from "./closure";
import type { buildHistoricalReplayScopeInternalStep1 } from "./buildHistoricalReplayScopeInternalStep1";
import type { buildHistoricalReplayScopeInternalStep2 } from "./buildHistoricalReplayScopeInternalStep2";

export async function buildHistoricalReplayScopeInternalStep3({
  executor,
  companyId,
  includeCompletedBatches,
  batchInfoMap,
  sourceInfos,
  safeSupplierIds,
  expectedRates,
}: Pick<
  Extract<Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep1>>, { done: false }>,
  "executor" | "companyId" | "includeCompletedBatches"
> &
  Pick<
    Extract<Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep2>>, { done: false }>,
    "batchInfoMap" | "sourceInfos" | "safeSupplierIds" | "expectedRates"
  >) {
  const universe = await loadContainerUniverse(executor, companyId);
  const canonicals = await computeCanonicalCosts(executor, companyId, universe);
  const canonicalRateByContainer = new Map<number, number>();
  const canonicalTotalUsdByContainer = new Map<number, number>();
  for (const canonical of canonicals) {
    if (canonical.fxUnresolved) continue;
    canonicalRateByContainer.set(canonical.universe.container.id, canonical.canonicalCostPerKgUsd);
    canonicalTotalUsdByContainer.set(canonical.universe.container.id, canonical.canonicalTotalUsd);
  }

  const plan = buildSelectedSupplierCorrectionPlan({
    batchInfoMap,
    sourceInfos,
    selectedSupplierIds: safeSupplierIds,
    expectedRateAtBatch: expectedRates,
    canonicalRateByContainer,
  });

  const eligibleClosureBatchIds = new Set<number>();
  for (const batchId of plan.closureBatchIds) {
    const batch = batchInfoMap.get(batchId);
    if (!batch) continue;
    if (!includeCompletedBatches && ["COMPLETED", "CLOSED"].includes(batch.status)) continue;
    eligibleClosureBatchIds.add(batchId);
  }
  return { canonicals, canonicalRateByContainer, canonicalTotalUsdByContainer, plan, eligibleClosureBatchIds };
}
