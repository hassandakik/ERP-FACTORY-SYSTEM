// Extracted from ./postOffloadHistoricalReplay.ts
import { type ExactReplaySnapshot, type ReplayWriteScope } from "../historicalCostReplay";

export const EXACT_UNDO_KIND = "HISTORICAL_REPLAY_EXACT_V1" as const;

export type PostOffloadHistoricalReplayStatus = "applied" | "no_changes" | "blocked" | "failed";

export interface PostOffloadHistoricalReplayResult {
  status: PostOffloadHistoricalReplayStatus;
  supplierId: number | null;
  containerId: number;
  chargeId?: number | null;
  reason?: string;
  code?: string;
  blockedReasons?: string[];
  suppliersApplied?: number;
  rawStockRowsUpdated?: number;
  sourcesUpdated?: number;
  batchesUpdated?: number;
  balesUpdated?: number;
  supplierRatesUpdated?: number;
  undoLogCreated?: boolean;
}

export interface ExactReplayUndoEnvelope {
  kind: typeof EXACT_UNDO_KIND;
  algorithmVersion: string;
  fingerprint: string;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  scope: ReplayWriteScope;
  baleIds: number[];
  before: ExactReplaySnapshot;
  after: ExactReplaySnapshot;
}
