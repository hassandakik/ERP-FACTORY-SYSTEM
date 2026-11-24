// Extracted from ./selectedScope.ts
import { type ReplayScopeInternal } from "./types";
import type { lockHistoricalReplayScopeRows } from "./lockHistoricalReplayScopeRows";
import type { collectHistoricalReplayCorrectionTargets } from "./collectHistoricalReplayCorrectionTargets";
import type { planHistoricalReplaySupplierCorrections } from "./planHistoricalReplaySupplierCorrections";
import type { selectSafeHistoricalReplaySuppliers } from "./selectSafeHistoricalReplaySuppliers";
import { sortNumbers } from "./lockHistoricalReplayScopeRows";

export async function assembleHistoricalReplayScope(
  {
    lockRows,
    executor,
    companyId,
    includeFinalizedBales,
    containerIdsToUpdate,
    rawStockIdToContainer,
    sourceIdsToUpdate,
    batchIdsToUpdate,
    sourceCorrections,
    batchCorrections,
    eligibleClosureBatchIds,
    plan,
    canonicalRateByContainer,
    canonicalTotalUsdByContainer,
    safeSupplierIds,
    safeSupplierRows,
    sourceInfos,
    fullPreview,
  }: Pick<
    Extract<Awaited<ReturnType<typeof lockHistoricalReplayScopeRows>>, { done: false }>,
    "lockRows" | "executor" | "companyId" | "includeFinalizedBales"
  > &
    Pick<
      Awaited<ReturnType<typeof collectHistoricalReplayCorrectionTargets>>,
      | "containerIdsToUpdate"
      | "rawStockIdToContainer"
      | "sourceIdsToUpdate"
      | "batchIdsToUpdate"
      | "sourceCorrections"
      | "batchCorrections"
    > &
    Pick<
      Awaited<ReturnType<typeof planHistoricalReplaySupplierCorrections>>,
      "eligibleClosureBatchIds" | "plan" | "canonicalRateByContainer" | "canonicalTotalUsdByContainer"
    > &
    Pick<
      Extract<Awaited<ReturnType<typeof selectSafeHistoricalReplaySuppliers>>, { done: false }>,
      "safeSupplierIds" | "safeSupplierRows" | "sourceInfos" | "fullPreview"
    >,
  availableBaleIdsToUpdate: number[],
  finalizedBaleIdsToUpdate: number[]
): Promise<ReplayScopeInternal> {
  if (lockRows) {
    if (containerIdsToUpdate.length > 0) {
      await executor.query(
        `SELECT id FROM factory_containers
         WHERE id = ANY($1) AND company_id = $2
         FOR UPDATE`,
        [containerIdsToUpdate, companyId]
      );
    }
    if (rawStockIdToContainer.size > 0) {
      await executor.query(
        `SELECT id FROM factory_raw_stock
         WHERE id = ANY($1) AND company_id = $2
         FOR UPDATE`,
        [[...rawStockIdToContainer.keys()], companyId]
      );
    }
    const closureIds = [...eligibleClosureBatchIds];
    if (closureIds.length > 0) {
      await executor.query(
        `SELECT id FROM factory_mix_batches
         WHERE id = ANY($1) AND company_id = $2
         FOR UPDATE`,
        [closureIds, companyId]
      );
    }
    if (sourceIdsToUpdate.length > 0) {
      await executor.query(
        `SELECT mbs.id
         FROM factory_mix_batch_sources mbs
         JOIN factory_mix_batches mb ON mb.id = mbs.mix_batch_id
         WHERE mbs.id = ANY($1) AND mb.company_id = $2
         FOR UPDATE OF mbs`,
        [sourceIdsToUpdate, companyId]
      );
    }
    const baleIdsToLock = includeFinalizedBales
      ? [...availableBaleIdsToUpdate, ...finalizedBaleIdsToUpdate]
      : availableBaleIdsToUpdate;
    if (baleIdsToLock.length > 0) {
      await executor.query(
        `SELECT id FROM factory_bales
         WHERE id = ANY($1) AND company_id = $2
         FOR UPDATE`,
        [baleIdsToLock, companyId]
      );
    }
  }

  return {
    supplierIds: sortNumbers([...safeSupplierIds]),
    containerIdsToUpdate: sortNumbers(containerIdsToUpdate),
    rawStockIdsToUpdate: sortNumbers([...rawStockIdToContainer.keys()]),
    sourceIdsToUpdate: sortNumbers(sourceIdsToUpdate),
    batchIdsToUpdate: sortNumbers(batchIdsToUpdate),
    availableBaleIdsToUpdate: sortNumbers(availableBaleIdsToUpdate),
    finalizedBaleIdsToUpdate: sortNumbers(finalizedBaleIdsToUpdate),
    blockedBatches: plan.blockedBatches
      .filter((batch) => plan.closureBatchIds.has(batch.batchId))
      .map((batch) => ({
        batchId: batch.batchId,
        batchCode: batch.batchCode,
        reasons: batch.reasons,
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
