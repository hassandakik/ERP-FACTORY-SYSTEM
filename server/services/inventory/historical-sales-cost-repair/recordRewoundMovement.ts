// Extracted from ./historicalSalesCostRepairRewind.ts — the per-movement tail of rewindCheckpointToLegacySales.
import Decimal from "decimal.js";
import {
  repairQuantity,
  posJournalCostIsNotInventoryRate,
  isExactValuationReset,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { historicalSaleProposalFromState } from "./historicalSalesCostRepairEngineReplay";
import { d } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import type { historicalSalesCostRepairRewindStep } from "./historicalSalesCostRepairRewindStep";
import type { resolveRewindInverseConflicts } from "./resolveRewindInverseConflicts";
import type { RewindCheckpointArgs } from "./historicalSalesCostRepairRewindTypes";

/** The state reconstructed before a movement, as step 3 returns it. */
export type RewindReversedMovement = Extract<
  ReturnType<typeof resolveRewindInverseConflicts>,
  { done: false }
>["reversed"];
/** Records sensitivity, the sale proposal and cost-memory resets for one rewound movement, then moves the rewind state back. */
export function recordRewoundMovement({
  hrw1,
  movement,
  key,
  stateAfter,
  reversed,
  forwardResetProvenSaleIds,
  proposalsBySaleId,
  checks,
  companyId,
  rewindStates,
}: {
  hrw1: ReturnType<typeof historicalSalesCostRepairRewindStep>;
  movement: HistoricalSalesRepairMovement;
  key: string;
  stateAfter: HistoricalInventoryState;
  reversed: RewindReversedMovement;
  forwardResetProvenSaleIds: RewindCheckpointArgs["forwardResetProvenSaleIds"];
  proposalsBySaleId: RewindCheckpointArgs["proposalsBySaleId"];
  checks: RewindCheckpointArgs["checks"];
  companyId: RewindCheckpointArgs["companyId"];
  rewindStates: RewindCheckpointArgs["rewindStates"];
}): void {
  const {
    rewindSensitivity,
    primaryHistoryByKey,
    rewindAmplification,
    REWIND_AMPLIFICATION_LIMIT,
    costMemoryResetByKey,
  } = hrw1;
  const afterQty = repairQuantity(stateAfter.quantity);
  const beforeQty = repairQuantity(reversed.stateBefore.quantity);
  const resolveSensitivity = () => rewindSensitivity.get(key) ?? (afterQty.gt(0) ? new Decimal(1).dividedBy(afterQty) : new Decimal(1));
  let sensitivity =
    resolveSensitivity();
  const matchesMovementQuantityDeltaGt = () => d(movement.quantityDelta).gt(0) && afterQty.gt(0) && beforeQty.gt(0);
  if (matchesMovementQuantityDeltaGt()) {
    sensitivity = Decimal.min(sensitivity.times(afterQty).dividedBy(beforeQty), new Decimal("1e15"));
  }
  rewindSensitivity.set(key, sensitivity);
  if (movement.sale && !forwardResetProvenSaleIds.has(movement.sale.salesItemId)) {
    const primaryProposal = historicalSaleProposalFromState(movement, reversed.stateBefore);
    proposalsBySaleId.set(movement.sale.salesItemId, primaryProposal);
    const primaryHistory = primaryHistoryByKey.get(key) ?? new Map<number, HistoricalSalesRepairProposal>();
    primaryHistory.set(movement.sale.salesItemId, primaryProposal);
    primaryHistoryByKey.set(key, primaryHistory);
    const amplification = rewindAmplification.get(key) ?? {
      max: new Decimal(0),
      maxSalesItemId: movement.sale.salesItemId,
      proposals: 0,
      over10: 0,
      over100: 0,
    };
    amplification.proposals += 1;
    if (sensitivity.gt(REWIND_AMPLIFICATION_LIMIT)) {
      // V35: a reconstruction this ill-conditioned is not proven even when
      // every local inverse replays exactly: one cent of model drift near
      // the checkpoint moves this sale's cost by more than a dollar.
      checks.push({
        companyId,
        locationId: movement.locationId,
        stockItemId: movement.stockItemId,
        salesItemId: movement.sale.salesItemId,
        code: "LEGACY_REWIND_ERROR_AMPLIFICATION_EXCEEDED",
        status: "block",
        expected: `<=${REWIND_AMPLIFICATION_LIMIT.toFixed(0)}`,
        actual: sensitivity.toFixed(2),
        detail: `Sales item ${movement.sale.salesItemId} rewound cost moves ${sensitivity.toFixed(
          2
        )} cents per cent of checkpoint-side model error`,
      });
    }
    if (sensitivity.gt(10)) amplification.over10 += 1;
    if (sensitivity.gt(100)) amplification.over100 += 1;
    if (sensitivity.gt(amplification.max)) {
      amplification.max = sensitivity;
      amplification.maxSalesItemId = movement.sale.salesItemId;
    }
    rewindAmplification.set(key, amplification);
  }
  const matchesExactValuationResetMovement = () => isExactValuationReset(movement) ||
    (d(movement.quantityDelta).gt(0) &&
      movement.unitCost !== null &&
      movement.unitCost !== undefined &&
      !posJournalCostIsNotInventoryRate(movement) &&
      repairQuantity(reversed.stateBefore.quantity).lte(0));
  if (matchesExactValuationResetMovement()) {
    costMemoryResetByKey.set(key, movement);
  }
  rewindStates.set(key, reversed.stateBefore);
}
