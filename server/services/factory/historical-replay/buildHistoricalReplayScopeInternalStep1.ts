// Extracted from ./selectedScope.ts
import { type ReplayQueryExecutor, type ReplayScopeInternal, type ReplaySummary } from "./types";

export function sortNumbers(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

export function emptySummary(): ReplaySummary {
  return {
    totalReceivedContainers: 0,
    containersScanned: 0,
    omittedContainers: 0,
    canonicalContainerMismatches: 0,
    suppliersScanned: 0,
    safeSuppliers: 0,
    manualReviewSuppliers: 0,
    supplierPricedSourcesScanned: 0,
    sourceMismatches: 0,
    batchesToUpdate: 0,
    completedBatchesToUpdate: 0,
    balesToUpdate: 0,
    finalizedBalesToUpdate: 0,
    unresolvedFx: 0,
    missingDates: 0,
    quantityTimelineMismatches: 0,
    ambiguousEventOrdering: 0,
    scanCoverageError: false,
  };
}

export function emptyScope(): ReplayScopeInternal {
  return {
    supplierIds: [],
    containerIdsToUpdate: [],
    rawStockIdsToUpdate: [],
    sourceIdsToUpdate: [],
    batchIdsToUpdate: [],
    availableBaleIdsToUpdate: [],
    finalizedBaleIdsToUpdate: [],
    blockedBatches: [],
    _safeSupplierRows: [],
    _sourceInfos: [],
    _sourceCorrections: new Map(),
    _batchCorrections: [],
    _canonicalRateByContainer: new Map(),
    _canonicalTotalUsdByContainer: new Map(),
    _rawStockIdToContainer: new Map(),
    _fullPreview: {
      summary: emptySummary(),
      supplierRows: [],
      containerRows: [],
      sourceRows: [],
      batchRows: [],
    },
  };
}

export async function buildHistoricalReplayScopeInternalStep1(params: {
  companyId: number;
  selectedSupplierIds: Set<number>;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
  lockRows?: boolean;
}) {
  const {
    companyId,
    selectedSupplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows = false,
  } = params;
  const requestedSupplierIds = sortNumbers([...selectedSupplierIds]);
  if (requestedSupplierIds.length === 0)
    return { done: true as const, value: emptyScope() satisfies Awaited<Promise<ReplayScopeInternal>> };

  if (lockRows) {
    await executor.query(
      `SELECT id FROM factory_suppliers
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [requestedSupplierIds, companyId]
    );
    await executor.query(
      `SELECT id FROM factory_containers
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
         AND fc.supplier_id = ANY($2)
         AND frs.deleted_at IS NULL
       FOR UPDATE OF frs`,
      [companyId, requestedSupplierIds]
    );
  }
  return {
    done: false as const,
    companyId,
    selectedSupplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows,
  };
}
