import {
  indexBlockedBatches,
  expandDependencies,
  addCompletedBatch,
  indexContainerRates,
  indexExpectedRates,
} from "./exactScopeDependencies";

import { type ReplayQueryExecutor, type ReplayScopeInternal } from "./types";
import { buildBatchConsumptionEvents, loadContainerUniverse } from "./read-model";
import { computeCanonicalCostsV6 } from "./canonicalCostsV6";
import { previewHistoricalCostReplayWithExecutor } from "./securePreview";
import { buildSelectedSupplierCorrectionPlan } from "./closure";
import { classifyReplayBalesForBatches } from "./baleClassification";
import { toMoney } from "../../../lib/money";
import { sortNumbers, emptyScope } from "./exactScopeV6Helpers";

/**
 * Exact selected-supplier closure using persisted target columns for mismatch
 * detection. In particular, container total mismatch compares against
 * final_payable_amount_usd rather than reconstructing receivedKg × rate.
 */
export async function buildExactHistoricalReplayScopeInternalV6(params: {
  companyId: number;
  selectedSupplierIds: Set<number>;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
  lockRows?: boolean;
}): Promise<ReplayScopeInternal> {
  const {
    companyId,
    selectedSupplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows = false,
  } = params;
  const requestedSupplierIds = sortNumbers([...selectedSupplierIds]);
  if (requestedSupplierIds.length === 0) return emptyScope();

  if (lockRows) {
    await executor.query(
      `SELECT id
       FROM factory_suppliers
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [requestedSupplierIds, companyId]
    );
    await executor.query(
      `SELECT id
       FROM factory_containers
       WHERE supplier_id = ANY($1)
         AND company_id = $2
         AND deleted_at IS NULL
       FOR UPDATE`,
      [requestedSupplierIds, companyId]
    );
    await executor.query(
      `SELECT frs.id
       FROM factory_raw_stock frs
       JOIN factory_containers fc ON fc.id = frs.container_id
       WHERE frs.company_id = $1
         AND fc.company_id = $1
         AND fc.supplier_id = ANY($2)
         AND frs.deleted_at IS NULL
         AND fc.deleted_at IS NULL
       FOR UPDATE OF frs`,
      [companyId, requestedSupplierIds]
    );
  }

  const fullPreview = await previewHistoricalCostReplayWithExecutor(executor, companyId);
  const safeSupplierRows = fullPreview.supplierRows.filter(
    (supplier) => supplier.safeToRepair && selectedSupplierIds.has(supplier.supplierId)
  );
  const safeSupplierIds = new Set(safeSupplierRows.map((supplier) => supplier.supplierId));
  if (safeSupplierIds.size === 0) return { ...emptyScope(), _fullPreview: fullPreview };

  const { sourceInfos, batchInfoMap } = await buildBatchConsumptionEvents(executor, companyId, safeSupplierIds);
  const previewSourceById = new Map(fullPreview.sourceRows.map((source) => [source.sourceId, source]));
  const expectedRates = indexExpectedRates(sourceInfos, previewSourceById);

  const universe = await loadContainerUniverse(executor, companyId);
  const canonicals = await computeCanonicalCostsV6(executor, companyId, universe);
  const { canonicalRateByContainer, canonicalTotalUsdByContainer } = indexContainerRates(canonicals);

  const plan = buildSelectedSupplierCorrectionPlan({
    batchInfoMap,
    sourceInfos,
    selectedSupplierIds: safeSupplierIds,
    expectedRateAtBatch: expectedRates,
    canonicalRateByContainer,
  });

  const optionBlockedReasons = new Map<number, string>();
  if (!includeCompletedBatches) {
    for (const correction of plan.changedBatchCorrections) {
      const batch = batchInfoMap.get(correction.batchId);
      addCompletedBatch(batch, optionBlockedReasons, correction);
    }

    expandDependencies(sourceInfos, optionBlockedReasons, plan);
  }

  const eligibleClosureBatchIds = new Set<number>();
  for (const batchId of plan.closureBatchIds) {
    if (!batchInfoMap.has(batchId) || optionBlockedReasons.has(batchId)) continue;
    eligibleClosureBatchIds.add(batchId);
  }

  const batchCorrections = plan.changedBatchCorrections.filter((correction) =>
    eligibleClosureBatchIds.has(correction.batchId)
  );
  const batchIdsToUpdate = sortNumbers(batchCorrections.map((correction) => correction.batchId));
  const sourceCorrections = new Map(
    [...plan.sourceCorrections].filter(([, correction]) => eligibleClosureBatchIds.has(correction.batchId))
  );
  const sourceIdsToUpdate = sortNumbers([...sourceCorrections.keys()]);

  const containerIdsToUpdate = sortNumbers(
    canonicals
      .filter((canonical) => {
        const supplierId = canonical.universe.container.supplierId;
        if (canonical.fxUnresolved || supplierId == null || !safeSupplierIds.has(supplierId)) return false;
        return (
          Math.abs(canonical.canonicalCostPerKgUsd - canonical.storedCostPerKgUsd) > 0.000001 ||
          Math.abs(canonical.canonicalTotalUsd - canonical.storedTotalUsd) > 0.01
        );
      })
      .map((canonical) => canonical.universe.container.id)
  );

  const rawStockIdToContainer = new Map<number, number>();
  if (containerIdsToUpdate.length > 0) {
    const rawStockResult = await executor.query<{
      id: number;
      container_id: number;
      cost_per_kg_usd: string | null;
    }>(
      `SELECT id, container_id, cost_per_kg_usd
       FROM factory_raw_stock
       WHERE company_id = $1
         AND container_id = ANY($2)
         AND deleted_at IS NULL`,
      [companyId, containerIdsToUpdate]
    );
    collectRawStockChanges(rawStockResult.rows, canonicalRateByContainer, rawStockIdToContainer);
  }

  const baleClassification = await classifyReplayBalesForBatches(executor, companyId, batchIdsToUpdate);
  const availableBaleIdsToUpdate = baleClassification.availableIds;
  const finalizedBaleIdsToUpdate = baleClassification.finalizedIds;

  if (lockRows) {
    await lockCorrectionRows(executor, companyId, {
      containerIdsToUpdate, rawStockIdToContainer, eligibleClosureBatchIds, sourceInfos,
      includeFinalizedBales, availableBaleIdsToUpdate, finalizedBaleIdsToUpdate,
    });
  }

  const blockedByBatchId = indexBlockedBatches(plan, optionBlockedReasons, batchInfoMap);

  return {
    supplierIds: sortNumbers([...safeSupplierIds]),
    containerIdsToUpdate,
    rawStockIdsToUpdate: sortNumbers([...rawStockIdToContainer.keys()]),
    sourceIdsToUpdate,
    batchIdsToUpdate,
    availableBaleIdsToUpdate,
    finalizedBaleIdsToUpdate,
    blockedBatches: [...blockedByBatchId.values()]
      .sort((left, right) => left.batchId - right.batchId)
      .map((blocked) => ({
        batchId: blocked.batchId,
        batchCode: blocked.batchCode,
        reasons: [...blocked.reasons].sort(),
      })),
    _safeSupplierRows: safeSupplierRows,
    _sourceInfos: sourceInfos.filter((source) => plan.closureBatchIds.has(source.batchId)),
    _sourceCorrections: sourceCorrections,
    _batchCorrections: batchCorrections,
    _canonicalRateByContainer: canonicalRateByContainer,
    _canonicalTotalUsdByContainer: canonicalTotalUsdByContainer,
    _rawStockIdToContainer: rawStockIdToContainer,
    _fullPreview: fullPreview,
  };
}

async function lockCorrectionRows(executor: ReplayQueryExecutor, companyId: number, scope: {
  containerIdsToUpdate: number[]; rawStockIdToContainer: Map<number, number>; eligibleClosureBatchIds: Set<number>;
  sourceInfos: { batchId: number; sourceId: number }[]; includeFinalizedBales: boolean;
  availableBaleIdsToUpdate: number[]; finalizedBaleIdsToUpdate: number[];
}) {
  const {
    containerIdsToUpdate, rawStockIdToContainer, eligibleClosureBatchIds, sourceInfos,
    includeFinalizedBales, availableBaleIdsToUpdate, finalizedBaleIdsToUpdate,
  } = scope;
  if (containerIdsToUpdate.length > 0) {
    await executor.query(
      `SELECT id
       FROM factory_containers
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [containerIdsToUpdate, companyId]
    );
  }
  if (rawStockIdToContainer.size > 0) {
    await executor.query(
      `SELECT id
       FROM factory_raw_stock
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [sortNumbers([...rawStockIdToContainer.keys()]), companyId]
    );
  }

  const closureBatchIds = sortNumbers([...eligibleClosureBatchIds]);
  if (closureBatchIds.length > 0) {
    await executor.query(
      `SELECT id
       FROM factory_mix_batches
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [closureBatchIds, companyId]
    );

    const closureSourceIds = sortNumbers(
      sourceInfos.filter((source) => eligibleClosureBatchIds.has(source.batchId)).map((source) => source.sourceId)
    );
    if (closureSourceIds.length > 0) {
      await executor.query(
        `SELECT mbs.id
         FROM factory_mix_batch_sources mbs
         JOIN factory_mix_batches mb ON mb.id = mbs.mix_batch_id
         WHERE mbs.id = ANY($1) AND mb.company_id = $2
         FOR UPDATE OF mbs`,
        [closureSourceIds, companyId]
      );
    }
  }

  const baleIdsToLock = includeFinalizedBales
    ? sortNumbers([...availableBaleIdsToUpdate, ...finalizedBaleIdsToUpdate])
    : availableBaleIdsToUpdate;
  if (baleIdsToLock.length > 0) {
    await executor.query(
      `SELECT id
       FROM factory_bales
       WHERE id = ANY($1)
         AND company_id = $2
         AND deleted_at IS NULL
       FOR UPDATE`,
      [baleIdsToLock, companyId]
    );
  }
}

function collectRawStockChanges(
  rows: { id: number; container_id: number; cost_per_kg_usd: string | null }[],
  canonicalRateByContainer: ReadonlyMap<number, number>,
  rawStockIdToContainer: Map<number, number>
) {
  for (const row of rows) {
    const expected = canonicalRateByContainer.get(row.container_id);
    if (expected == null) continue;
    const stored = toMoney(row.cost_per_kg_usd).toNumber();
    if (Math.abs(expected - stored) > 0.000001) {
      rawStockIdToContainer.set(row.id, row.container_id);
    }
  }
}
