// Extracted from ./types.ts

export type ReplayBlockReason =
  | "INVENTORY_SUPPLIER_UNRESOLVED"
  | "ADJUSTMENT_VALUATION_UNCLASSIFIED"
  | "SUPPLIER_TIMELINE_UNAVAILABLE"
  | "MISSING_SUPPLIER_TIMELINE"
  | "TIMELINE_QUANTITY_MISMATCH"
  | "MISSING_EVENT_DATES"
  | "TIMELINE_ORDER_AMBIGUOUS"
  | "UNRESOLVED_FX"
  | "MIXED_BATCH_SUPPLIER_SCOPE_INCOMPLETE"
  | "BATCH_DEPENDENCY_CYCLE"
  | "UPSTREAM_BATCH_MISSING"
  | "ZERO_WEIGHT_SOURCE"
  | "MANUAL_REVIEW_SOURCE"
  | "UPSTREAM_BATCH_BLOCKED"
  | "MISSING_SUPPLIER_RATE"
  | "DIRECT_CONTAINER_MISSING"
  | "COMPLETED_BATCH_REQUIRES_INCLUDE_COMPLETED"
  | "UPSTREAM_COMPLETED_BATCH_EXCLUDED";

export interface ReplaySourceRow {
  sourceId: number;
  batchId: number;
  batchCode: string;
  batchDate: string | null;
  supplierId: number | null;
  containerId: number | null;
  pricingBasis: string;
  storedCostPerKg: number;
  expectedHistoricalCostPerKg: number;
  storedTotalCost: number;
  expectedTotalCost: number;
  weightKg: number;
  safeToRepair: boolean;
  reason: string | null;
}

export interface ReplaySupplierRow {
  supplierId: number;
  supplierName: string;
  startingRate: number;
  endingExpectedRate: number;
  currentStoredRate: number;
  replayRemainingKg: number;
  authoritativeRemainingKg: number;
  safeToRepair: boolean;
  reasons: string[];
  eventCount: number;
  affectedContainerCount: number;
  affectedSourceCount: number;
  affectedBatchCount: number;
  affectedBaleCount: number;
}

export interface ReplaySafetyGateDetails {
  unresolvedInventorySupplierSources: number;
  unclassifiedValuedAdjustments: number;
  unresolvedFx: number;
  missingDates: number;
  quantityTimelineMismatches: number;
  ambiguousEventOrdering: number;
  incompleteMixedBatchSupplierScopes: number;
  /** Added by securePreview; optional only for legacy low-level preview constructors. */
  missingSupplierTimelines?: number;
  blockedBatches: number;
  scanCoverageError: boolean;
}

/** Per-supplier financial impact projected by the replay. */
export interface ReplaySupplierFinancialImpact {
  supplierId: number;
  supplierName: string;
  authoritativeRemainingKg: number;
  replayRemainingKg: number;
  currentStoredRate: number;
  endingExpectedRate: number;
  currentValue: number;
  projectedValue: number;
  valueDifference: number;
}

export interface ReplayBatchFinancialImpact {
  batchId: number;
  batchCode: string;
  currentTotalCost: number;
  projectedTotalCost: number;
  valueDifference: number;
}

/** Financial impact summary added to the preview in V7. */
export interface ReplayFinancialImpact {
  currentRawMaterialAsset: number;
  projectedRawMaterialAsset: number;
  rawMaterialDifference: number;
  currentNetPosition: number | null;
  projectedNetPosition: number | null;
  otherLedgerEffect: number;
  completedBatchesAffected: number;
  availableBalesAffected: number;
  finalizedBalesExcluded: number;
  supplierImpacts: ReplaySupplierFinancialImpact[];
  allSafetyGatesPassed: boolean;
  safetyGateDetails: ReplaySafetyGateDetails;
  currentBalanceOnTableAsset?: number;
  projectedBalanceOnTableAsset?: number;
  balanceOnTableDifference?: number;
  otherNetPositionEffect?: number;
  totalNetPositionEffect?: number;
  batchImpacts?: ReplayBatchFinancialImpact[];
}

export interface SupplierEvent {
  kind: "RECEIPT" | "ADD_ADJUSTMENT" | "REMOVE_ADJUSTMENT" | "DEDUCT_ADJUSTMENT" | "BATCH_CONSUMPTION";
  effectiveDate: string;
  createdAt: number;
  stableId: number;
  containerId?: number;
  canonicalRateUsd?: number;
  receiptKg?: number;
  adjustKg?: number;
  costPerKgUsd?: number | null;
  /** Explicit valuation basis for ADD adjustments (Phase V7). */
  valuationBasis?: string;
  removeKg?: number;
  batchId?: number;
  batchCode?: string;
  consumptionKg?: number;
  sourceIds?: number[];
}

export interface SourceInfo {
  sourceId: number;
  batchId: number;
  batchCode: string;
  batchDate: string | null;
  supplierId: number | null;
  containerId: number | null;
  sourceBatchId: number | null;
  weightKg: number;
  storedCostPerKg: number;
  storedTotalCost: number;
  pricingBasis: string;
  /** Explicit inventory ownership column from Phase V7 migration.
   *  Null for BATCH sources (by design) and for unresolved historical rows. */
  inventorySupplierId: number | null;
}
