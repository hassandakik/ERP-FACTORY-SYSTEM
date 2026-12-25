import Decimal from "decimal.js";
import type { BatchCorrection, BatchInfo, BlockedBatch, SourceCorrection, SourceInfo } from "./types";
import {
  buildSelectedSupplierBatchClosure,
  needsBatchUpdate,
  type SelectedSupplierCorrectionPlan,
} from "./closureFinalHelpers";
export { buildSelectedSupplierBatchClosure, type SelectedSupplierCorrectionPlan } from "./closureFinalHelpers";

/** Sources whose stored cost differs from the corrected one by more than rounding. */
function addSourceCorrections(
  sources: SourceInfo[],
  correctedSourceCosts: Map<number, number>,
  sourceCorrections: Map<number, SourceCorrection>
) {
  for (const source of sources) {
    const expectedSourceCost = correctedSourceCosts.get(source.sourceId);
    if (expectedSourceCost == null) continue;
    const expectedSourceTotal = new Decimal(source.weightKg).times(expectedSourceCost).toDecimalPlaces(6).toNumber();
    if (
      Math.abs(expectedSourceCost - source.storedCostPerKg) <= 0.000001 &&
      Math.abs(expectedSourceTotal - source.storedTotalCost) <= 0.01
    ) {
      continue;
    }
    sourceCorrections.set(source.sourceId, {
      sourceId: source.sourceId,
      batchId: source.batchId,
      pricingBasis: source.pricingBasis,
      weightKg: source.weightKg,
      expectedCostPerKg: expectedSourceCost,
      expectedTotalCost: expectedSourceTotal,
    });
  }
}

/**
 * Compute exact correction math for the selected-supplier downstream closure.
 * Selected supplier sources use historical replay rates, direct-container inputs
 * use canonical landed costs, and internal BATCH inputs use corrected upstream
 * batch costs. Unselected supplier and external BATCH inputs remain persisted
 * external inputs so choosing one supplier cannot silently expand supplier scope.
 */
export function buildSelectedSupplierCorrectionPlan(params: {
  batchInfoMap: Map<number, BatchInfo>;
  sourceInfos: SourceInfo[];
  selectedSupplierIds: Set<number>;
  expectedRateAtBatch: Map<string, number>;
  canonicalRateByContainer: Map<number, number>;
}): SelectedSupplierCorrectionPlan {
  const { batchInfoMap, sourceInfos, selectedSupplierIds, expectedRateAtBatch, canonicalRateByContainer } = params;
  const { rootBatchIds, closureBatchIds } = buildSelectedSupplierBatchClosure(sourceInfos, selectedSupplierIds);

  const sourcesByBatch = new Map<number, SourceInfo[]>();
  for (const source of sourceInfos) {
    if (!closureBatchIds.has(source.batchId)) continue;
    const sources = sourcesByBatch.get(source.batchId) ?? [];
    sources.push(source);
    sourcesByBatch.set(source.batchId, sources);
  }

  const internalDependencies = new Map<number, Set<number>>();
  const dependents = new Map<number, Set<number>>();
  const inDegree = new Map<number, number>();
  const blockedIds = new Set<number>();
  const reasonByBatch = new Map<number, string>();

  const processBatches = () => {
    for (const batchId of closureBatchIds) inDegree.set(batchId, 0);
    for (const source of sourceInfos) {
      if (!closureBatchIds.has(source.batchId) || source.pricingBasis !== "BATCH") continue;
      if (source.sourceBatchId == null || !batchInfoMap.has(source.sourceBatchId)) {
        blockedIds.add(source.batchId);
        reasonByBatch.set(source.batchId, "UPSTREAM_BATCH_MISSING");
        continue;
      }
      if (!closureBatchIds.has(source.sourceBatchId)) continue;

      const upstreams = internalDependencies.get(source.batchId) ?? new Set<number>();
      if (upstreams.has(source.sourceBatchId)) continue;
      upstreams.add(source.sourceBatchId);
      internalDependencies.set(source.batchId, upstreams);
      inDegree.set(source.batchId, (inDegree.get(source.batchId) ?? 0) + 1);
      const downstream = dependents.get(source.sourceBatchId) ?? new Set<number>();
      downstream.add(source.batchId);
      dependents.set(source.sourceBatchId, downstream);
    }
  };
  processBatches();

  const queue = [...closureBatchIds].filter((batchId) => (inDegree.get(batchId) ?? 0) === 0);
  const processOrder: number[] = [];
  const collectVisitedBatches = () => {
    const visited = new Set<number>();
    for (let batchId = queue.shift(); batchId !== undefined; batchId = queue.shift()) {
      if (visited.has(batchId)) continue;
      visited.add(batchId);
      processOrder.push(batchId);
      for (const downstream of dependents.get(batchId) ?? []) {
        const nextDegree = (inDegree.get(downstream) ?? 0) - 1;
        inDegree.set(downstream, nextDegree);
        if (nextDegree === 0) queue.push(downstream);
      }
    }
    return visited;
  };
  const visited = collectVisitedBatches();

  const cycleBatchIds = new Set<number>();
  for (const batchId of closureBatchIds) {
    if (!visited.has(batchId)) cycleBatchIds.add(batchId);
  }

  const correctedBatchCost = new Map<number, number>();
  const allBatchPlans: BatchCorrection[] = [];
  const collectSourceCorrections = () => {
    const sourceCorrections = new Map<number, SourceCorrection>();

    for (const batchId of processOrder) {
      if (cycleBatchIds.has(batchId) || blockedIds.has(batchId)) continue;
      const batch = batchInfoMap.get(batchId);
      const sources = sourcesByBatch.get(batchId) ?? [];
      if (!batch || sources.length === 0) continue;

      const blockedUpstream = sources.some(
        (source) =>
          source.pricingBasis === "BATCH" &&
          source.sourceBatchId != null &&
          closureBatchIds.has(source.sourceBatchId) &&
          (cycleBatchIds.has(source.sourceBatchId) || blockedIds.has(source.sourceBatchId))
      );
      if (blockedUpstream) {
        blockedIds.add(batchId);
        reasonByBatch.set(batchId, "UPSTREAM_BATCH_BLOCKED");
        continue;
      }

      let totalCost = new Decimal(0);
      let totalWeight = new Decimal(0);
      let blocked = false;
      const calculateSourceCosts = () => {
        const correctedSourceCosts = new Map<number, number>();

        for (const source of sources) {
          const weight = new Decimal(source.weightKg);
          if (weight.lte(0)) {
            blockedIds.add(batchId);
            reasonByBatch.set(batchId, "ZERO_WEIGHT_SOURCE");
            blocked = true;
            break;
          }

          const rejectSource = (reason: string) => {
            blockedIds.add(batchId);
            reasonByBatch.set(batchId, reason);
            return null;
          };
          const upstreamBatchCost = () => {
            if (source.sourceBatchId == null || !batchInfoMap.has(source.sourceBatchId))
              return rejectSource("UPSTREAM_BATCH_MISSING");
            if (closureBatchIds.has(source.sourceBatchId)) {
              const upstreamCost = correctedBatchCost.get(source.sourceBatchId);
              if (upstreamCost == null) return rejectSource("UPSTREAM_BATCH_BLOCKED");
              return upstreamCost;
            }
            return source.storedCostPerKg;
          };
          const resolveSourceCost = () => {
            if (source.pricingBasis === "BATCH") return upstreamBatchCost();
            if (
              source.pricingBasis === "SUPPLIER_LOCKED_RATE" &&
              source.supplierId != null &&
              selectedSupplierIds.has(source.supplierId)
            ) {
              const expected = expectedRateAtBatch.get(`${source.supplierId}:${source.batchId}`);
              if (expected == null) return rejectSource("MISSING_SUPPLIER_RATE");
              return expected;
            }
            if (source.pricingBasis === "CONTAINER_DIRECT") {
              if (source.containerId == null) return rejectSource("DIRECT_CONTAINER_MISSING");
              const canonical = canonicalRateByContainer.get(source.containerId);
              if (canonical == null) return rejectSource("UNRESOLVED_FX");
              return canonical;
            }
            if (source.pricingBasis === "MANUAL_REVIEW") return rejectSource("MANUAL_REVIEW_SOURCE");
            return source.storedCostPerKg;
          };
          const correctedCostPerKg = resolveSourceCost();
          if (correctedCostPerKg === null) {
            blocked = true;
            break;
          }

          correctedSourceCosts.set(source.sourceId, correctedCostPerKg);
          totalCost = totalCost.plus(weight.times(correctedCostPerKg));
          totalWeight = totalWeight.plus(weight);
        }
        return correctedSourceCosts;
      };
      const correctedSourceCosts = calculateSourceCosts();

      if (blocked) continue;
      const expectedCostPerKg = totalWeight.gt(0) ? totalCost.div(totalWeight).toDecimalPlaces(6).toNumber() : 0;
      const expectedTotalCost = totalCost.toDecimalPlaces(6).toNumber();
      correctedBatchCost.set(batchId, expectedCostPerKg);

      const correction: BatchCorrection = {
        batchId,
        batchCode: batch.batchCode,
        status: batch.status,
        batchDate: batch.batchDate,
        storedCostPerKg: batch.storedCostPerKg,
        expectedCostPerKg,
        storedTotalCost: batch.storedTotalCost,
        expectedTotalCost,
        correctedSourceCosts,
      };
      allBatchPlans.push(correction);
      addSourceCorrections(sources, correctedSourceCosts, sourceCorrections);
    }
    return sourceCorrections;
  };
  const sourceCorrections = collectSourceCorrections();

  const findBlockedBatches = () => {
    const blockedBatches: BlockedBatch[] = [];
    for (const batchId of cycleBatchIds) {
      const batch = batchInfoMap.get(batchId);
      if (!batch) continue;
      blockedBatches.push({
        batchId,
        batchCode: batch.batchCode,
        reasons: ["BATCH_DEPENDENCY_CYCLE"],
        dependencyPath: [],
      });
    }
    for (const batchId of blockedIds) {
      if (cycleBatchIds.has(batchId)) continue;
      const batch = batchInfoMap.get(batchId);
      if (!batch) continue;
      blockedBatches.push({
        batchId,
        batchCode: batch.batchCode,
        reasons: [reasonByBatch.get(batchId) ?? "UPSTREAM_BATCH_BLOCKED"],
        dependencyPath: [],
      });
    }
    return blockedBatches;
  };
  const blockedBatches = findBlockedBatches();

  return {
    rootBatchIds,
    closureBatchIds,
    allBatchPlans,
    changedBatchCorrections: allBatchPlans.filter(needsBatchUpdate),
    sourceCorrections,
    blockedBatches,
  };
}
