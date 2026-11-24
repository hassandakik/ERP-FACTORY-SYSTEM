// Extracted from ./selectedScope.ts
import { computeCanonicalCosts, loadContainerUniverse } from "./read-model";
import { buildSelectedSupplierCorrectionPlan } from "./closure";
import type { lockHistoricalReplayScopeRows } from "./lockHistoricalReplayScopeRows";
import type { selectSafeHistoricalReplaySuppliers } from "./selectSafeHistoricalReplaySuppliers";

export async function planHistoricalReplaySupplierCorrections({
  executor,
  companyId,
  includeCompletedBatches,
  batchInfoMap,
  sourceInfos,
  safeSupplierIds,
  expectedRates,
}: Pick<
  Extract<Awaited<ReturnType<typeof lockHistoricalReplayScopeRows>>, { done: false }>,
  "executor" | "companyId" | "includeCompletedBatches"
> &
  Pick<
    Extract<Awaited<ReturnType<typeof selectSafeHistoricalReplaySuppliers>>, { done: false }>,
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
