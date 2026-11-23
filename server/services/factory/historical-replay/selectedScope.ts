import crypto from "crypto";
import { pool } from "../../../db";
import {
  FINALIZED_BALE_STATUSES,
  REPLAY_ALGORITHM_VERSION,
  type HistoricalReplayPreviewResult,
  type ReplayQueryExecutor,
  type ReplayScopeInternal,
  type ReplayWriteScope,
} from "./types";
import { buildHistoricalReplayScopeInternalStep1, sortNumbers } from "./buildHistoricalReplayScopeInternalStep1";
import { buildHistoricalReplayScopeInternalStep2 } from "./buildHistoricalReplayScopeInternalStep2";
import { buildHistoricalReplayScopeInternalStep3 } from "./buildHistoricalReplayScopeInternalStep3";
import { buildHistoricalReplayScopeInternalStep4 } from "./buildHistoricalReplayScopeInternalStep4";
import { buildHistoricalReplayScopeInternalStep5 } from "./buildHistoricalReplayScopeInternalStep5";
export { captureReplaySnapshot } from "./scope";

export function buildNotFinalizedClause(includeFinalizedBales: boolean): string {
  if (includeFinalizedBales) return `status NOT IN ('DELETED','REMOVED')`;
  return `status NOT IN ('DELETED','REMOVED','${FINALIZED_BALE_STATUSES.join("','")}')
          AND dispatch_batch_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM customer_order_bales WHERE bale_id = fb.id)
          AND NOT EXISTS (SELECT 1 FROM factory_invoice_loading_bales WHERE bale_id = fb.id)`;
}

export function normalizeReplayWriteScope(scope: ReplayWriteScope): ReplayWriteScope {
  return {
    supplierIds: sortNumbers(scope.supplierIds),
    containerIdsToUpdate: sortNumbers(scope.containerIdsToUpdate),
    rawStockIdsToUpdate: sortNumbers(scope.rawStockIdsToUpdate),
    sourceIdsToUpdate: sortNumbers(scope.sourceIdsToUpdate),
    batchIdsToUpdate: sortNumbers(scope.batchIdsToUpdate),
    availableBaleIdsToUpdate: sortNumbers(scope.availableBaleIdsToUpdate),
    finalizedBaleIdsToUpdate: sortNumbers(scope.finalizedBaleIdsToUpdate),
    blockedBatches: [...scope.blockedBatches]
      .map((batch) => ({
        batchId: batch.batchId,
        batchCode: batch.batchCode,
        reasons: [...new Set(batch.reasons)].sort(),
      }))
      .sort((left, right) => left.batchId - right.batchId),
  };
}

export function replayWriteScopesEqual(expected: ReplayWriteScope, actual: ReplayWriteScope): boolean {
  return JSON.stringify(normalizeReplayWriteScope(expected)) === JSON.stringify(normalizeReplayWriteScope(actual));
}

export function computeReplayFingerprint(
  companyId: number,
  supplierIds: number[],
  preview: HistoricalReplayPreviewResult,
  opts: { includeCompletedBatches: boolean; includeFinalizedBales: boolean },
  scope?: ReplayWriteScope
): string {
  const normalizedScope = scope ? normalizeReplayWriteScope(scope) : undefined;
  const selectedSupplierIds = sortNumbers(supplierIds);
  const sourceIds = new Set(normalizedScope?.sourceIdsToUpdate ?? preview.sourceRows.map((row) => row.sourceId));
  const batchIds = new Set(normalizedScope?.batchIdsToUpdate ?? preview.batchRows.map((row) => row.batchId));
  const containerIds = new Set(
    normalizedScope?.containerIdsToUpdate ??
      preview.containerRows
        .filter((row) => selectedSupplierIds.includes(row.supplierId ?? -1))
        .map((row) => row.containerId)
  );

  const payload = {
    algorithmVersion: REPLAY_ALGORITHM_VERSION,
    companyId,
    supplierIds: selectedSupplierIds,
    includeCompletedBatches: opts.includeCompletedBatches,
    includeFinalizedBales: opts.includeFinalizedBales,
    scope: normalizedScope,
    supplierEndingRates: preview.supplierRows
      .filter((supplier) => selectedSupplierIds.includes(supplier.supplierId))
      .sort((left, right) => left.supplierId - right.supplierId)
      .map((supplier) => ({
        id: supplier.supplierId,
        endingRate: supplier.endingExpectedRate,
        replayKg: supplier.replayRemainingKg,
        authoritativeKg: supplier.authoritativeRemainingKg,
        currentStoredRate: supplier.currentStoredRate,
        safeToRepair: supplier.safeToRepair,
      })),
    sourceData: preview.sourceRows
      .filter((source) => sourceIds.has(source.sourceId))
      .sort((left, right) => left.sourceId - right.sourceId)
      .map((source) => ({
        id: source.sourceId,
        batchId: source.batchId,
        supplierId: source.supplierId,
        containerId: source.containerId,
        pricingBasis: source.pricingBasis,
        weightKg: source.weightKg,
        storedCostPerKg: source.storedCostPerKg,
        expectedHistoricalCostPerKg: source.expectedHistoricalCostPerKg,
      })),
    batchData: preview.batchRows
      .filter((batch) => batchIds.has(batch.batchId))
      .sort((left, right) => left.batchId - right.batchId)
      .map((batch) => ({
        batchId: batch.batchId,
        status: batch.status,
        storedCostPerKg: batch.storedCostPerKg,
        expectedCostPerKg: batch.expectedCostPerKg,
        storedTotalCost: batch.storedTotalCost,
        expectedTotalCost: batch.expectedTotalCost,
      })),
    containerData: preview.containerRows
      .filter((container) => containerIds.has(container.containerId))
      .sort((left, right) => left.containerId - right.containerId)
      .map((container) => ({
        id: container.containerId,
        supplierId: container.supplierId,
        storedCostPerKgUsd: container.storedCostPerKgUsd,
        canonicalCostPerKgUsd: container.canonicalCostPerKgUsd,
        storedTotalUsd: container.storedTotalUsd,
        canonicalTotalUsd: container.canonicalTotalUsd,
        safeToRepair: container.safeToRepair,
      })),
  };
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function buildHistoricalReplayScope(params: {
  companyId: number;
  selectedSupplierIds: Set<number>;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
}): Promise<ReplayWriteScope> {
  const internal = await buildHistoricalReplayScopeInternal({ ...params, lockRows: false });
  return normalizeReplayWriteScope(internal);
}

export async function buildHistoricalReplayScopeInternal(params: {
  companyId: number;
  selectedSupplierIds: Set<number>;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
  lockRows?: boolean;
}): Promise<ReplayScopeInternal> {
  const step1Result = await buildHistoricalReplayScopeInternalStep1(params);
  if (step1Result.done) return step1Result.value;
  const { companyId, selectedSupplierIds, includeCompletedBatches, includeFinalizedBales, executor, lockRows } =
    step1Result;

  const step2Result = await buildHistoricalReplayScopeInternalStep2({ executor, companyId, selectedSupplierIds });
  if (step2Result.done) return step2Result.value;
  const { fullPreview, safeSupplierRows, safeSupplierIds, sourceInfos, batchInfoMap, expectedRates } = step2Result;

  const step3Result = await buildHistoricalReplayScopeInternalStep3({
    executor,
    companyId,
    includeCompletedBatches,
    batchInfoMap,
    sourceInfos,
    safeSupplierIds,
    expectedRates,
  });
  const { canonicals, canonicalRateByContainer, canonicalTotalUsdByContainer, plan, eligibleClosureBatchIds } =
    step3Result;

  const step4Result = await buildHistoricalReplayScopeInternalStep4({
    plan,
    eligibleClosureBatchIds,
    canonicals,
    canonicalRateByContainer,
    safeSupplierIds,
    executor,
    companyId,
  });
  const {
    batchCorrections,
    batchIdsToUpdate,
    sourceCorrections,
    sourceIdsToUpdate,
    containerIdsToUpdate,
    rawStockIdToContainer,
  } = step4Result;

  const availableBaleIdsToUpdate: number[] = [];
  const finalizedBaleIdsToUpdate: number[] = [];
  if (batchIdsToUpdate.length > 0) {
    const finalizedIn = FINALIZED_BALE_STATUSES.map((status) => `'${status}'`).join(",");
    const baleResult = await executor.query<{ id: number; is_finalized: boolean }>(
      `SELECT fb.id,
              (fb.status IN (${finalizedIn})
                OR fb.dispatch_batch_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM customer_order_bales cob WHERE cob.bale_id = fb.id)
                OR EXISTS (SELECT 1 FROM factory_invoice_loading_bales filb WHERE filb.bale_id = fb.id)
              ) AS is_finalized
       FROM factory_bales fb
       WHERE fb.mix_batch_id = ANY($1)
         AND fb.company_id = $2
         AND fb.status NOT IN ('DELETED','REMOVED')`,
      [batchIdsToUpdate, companyId]
    );
    for (const bale of baleResult.rows) {
      if (bale.is_finalized) finalizedBaleIdsToUpdate.push(bale.id);
      else availableBaleIdsToUpdate.push(bale.id);
    }
  }

  return await buildHistoricalReplayScopeInternalStep5(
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
    },
    availableBaleIdsToUpdate,
    finalizedBaleIdsToUpdate
  );
}

export async function computeReplayWriteScope(
  companyId: number,
  requestedSupplierIds: number[],
  _preview: HistoricalReplayPreviewResult,
  opts: { includeCompletedBatches: boolean; includeFinalizedBales: boolean },
  executor: ReplayQueryExecutor = pool as ReplayQueryExecutor
): Promise<{
  safeSupplierIds: Set<number>;
  containerIds: Set<number>;
  batchIdsToApply: Set<number>;
  sourceIds: Set<number>;
  baleCount: number;
}> {
  const scope = await buildHistoricalReplayScope({
    companyId,
    selectedSupplierIds: new Set(requestedSupplierIds),
    includeCompletedBatches: opts.includeCompletedBatches,
    includeFinalizedBales: opts.includeFinalizedBales,
    executor,
  });
  return {
    safeSupplierIds: new Set(scope.supplierIds),
    containerIds: new Set(scope.containerIdsToUpdate),
    batchIdsToApply: new Set(scope.batchIdsToUpdate),
    sourceIds: new Set(scope.sourceIdsToUpdate),
    baleCount:
      scope.availableBaleIdsToUpdate.length + (opts.includeFinalizedBales ? scope.finalizedBaleIdsToUpdate.length : 0),
  };
}
