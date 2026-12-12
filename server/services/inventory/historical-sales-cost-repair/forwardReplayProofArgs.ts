// Extracted from ./inferForwardReplayOpeningStates.ts — the forward-replay proof arguments its stages index into.
import type {
  HistoricalInventoryState,
  HistoricalSalesRepairMovement,
  HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import type { RepairCheck, StockItemRow, ValuationCheckpoint } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";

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
