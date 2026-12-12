// Extracted from ./historicalSalesCostRepairEras.ts
import type { HistoricalSalesRepairProposal } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import type { RepairCheck } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";

/** Shared (mutated in place) inputs of the forward era proofs of one company. */
export type EraProofContext = {
  companyId: number;
  checks: RepairCheck[];
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>;
  closedEraProvenSaleIds: Set<number>;
  REWIND_FAILURE_BLOCKS: RegExp;
  blockedSaleCodes: Map<number, RepairCheck[]>;
};

/** Sales priced by an era proof and sales it blocked for disagreeing with the checkpoint rewind. */
export type EraProofCounts = { proven: number; conflicts: number };
