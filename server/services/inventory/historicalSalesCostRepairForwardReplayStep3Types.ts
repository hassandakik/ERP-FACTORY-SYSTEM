// Extracted from ./historicalSalesCostRepairForwardReplayStep3.ts — the forward-replay proof arguments its stages index into.
import type {
  HistoricalInventoryState,
  HistoricalSalesRepairMovement,
  HistoricalSalesRepairProposal,
} from "./historicalSalesCostRepairEngine";
import type { RepairCheck, StockItemRow, ValuationCheckpoint } from "./historicalSalesCostRepairTypes";

/** The argument object of proveOpeningForwardReplay, named so its stages can index into it. */
export type ForwardReplayProofArgs = {
  companyId: number;
  checkpoint: ValuationCheckpoint;
  checks: RepairCheck[];
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>;
  evidencedOpeningStates: Map<string, HistoricalInventoryState>;
  checkpointStates: Map<string, HistoricalInventoryState>;
  checkpointTargetKeys: Set<string>;
  normalizedMovementsAscending: HistoricalSalesRepairMovement[];
  fallbackMovementsInCheckpoint: HistoricalSalesRepairMovement[];
  legacyTransferFallbackItemIds: Set<number>;
  forwardReplayResolvedKeys: Set<string>;
  fallbackProvenItemIds: Set<number>;
  movementsAscending: HistoricalSalesRepairMovement[];
  stockItemById: Map<number, StockItemRow>;
  targetKeysByItem: Map<number, string[]>;
};
