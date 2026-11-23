// Extracted from ./spMigrationCutoverReadiness.ts
export type LocationMapRow = {
  sourceLocationId: number | null;
  targetLocationId: number;
  sourceCode: string | null;
  sourceName: string | null;
  method: string;
};

export type CutoverReadinessStockDiff = {
  sourceInventoryId: number;
  targetInventoryId: number | null;
  sourceStockItemId: number;
  targetStockItemId: number;
  sourceLocationId: number | null;
  targetLocationId: number;
  sourceQty: number;
  targetQty: number;
  sourceRate: number;
  targetRate: number;
};

export type CutoverReadinessUnmappedInventory = {
  sourceInventoryId: number;
  sourceStockItemId: number;
  sourceLocationId: number | null;
  missing: string;
};

export type CutoverReadiness = {
  sourceCompanyId: number;
  targetCompanyId: number;
  canPrepare: boolean;
  canFinalize: boolean;
  blockers: Array<{ code: string; message: string; count?: number; detail?: unknown }>;
  deltas: Array<{ code: string; message: string; count: number }>;
  counts: {
    sourceInventoryRows: number;
    stockDiffs: number;
    unmappedInventory: number;
    salesDelta: number;
    containerDelta: number;
    suspenseEntries: number;
    chargeReview: number;
    chargeUnmapped: number;
    unbalancedVouchers: number;
    targetLiveActivity: number;
    unmappablePosUsers: number;
  };
  stockDiffs: CutoverReadinessStockDiff[];
  unmappedInventory: CutoverReadinessUnmappedInventory[];
};

/** The blocker list `buildCutoverReadiness` accumulates (the response type also allows a `detail`). */
export type CutoverReadinessBlockerList = Array<{ code: string; message: string; count?: number }>;
/** The delta list `buildCutoverReadiness` accumulates. */
export type CutoverReadinessDeltaList = Array<{ code: string; message: string; count: number }>;
