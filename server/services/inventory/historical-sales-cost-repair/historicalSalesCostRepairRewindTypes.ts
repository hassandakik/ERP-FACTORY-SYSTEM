// Extracted from ./historicalSalesCostRepairRewind.ts — the checkpoint-rewind argument object its stages index into.
import type {
  HistoricalInventoryState,
  HistoricalSalesRepairMovement,
  HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import type { RepairCheck } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";

/** The argument object of rewindCheckpointToLegacySales, named so its stages can index into it. */
export type RewindCheckpointArgs = {
  companyId: number;
  traceRewind: (key: string, line: string) => void;
  checks: RepairCheck[];
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>;
  unavailableKeys: Set<string>;
  checkpointTargetKeys: Set<string>;
  rewindStates: Map<string, HistoricalInventoryState>;
  movementsInCheckpoint: HistoricalSalesRepairMovement[];
  priorCostMemoryRateHints: Map<string, string>;
  targetLegacySaleMovementsByKey: Map<string, HistoricalSalesRepairMovement[]>;
  forwardReplayResolvedKeys: Set<string>;
  movementsAscending: HistoricalSalesRepairMovement[];
  forwardResetProvenSaleIds: Set<number>;
};
