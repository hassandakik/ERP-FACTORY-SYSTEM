// Extracted from ./exactScopeV6.ts
import { emptySummary } from "./scopeHelpers";
import type { ReplayScopeInternal } from "./types";

export function sortNumbers(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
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
