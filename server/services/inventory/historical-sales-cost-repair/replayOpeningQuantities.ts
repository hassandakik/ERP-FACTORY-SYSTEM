import Decimal from "decimal.js";
import {
  repairQuantity,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { QTY_TOLERANCE, d } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";

export function inferOpeningQuantity(
  checkpointState: HistoricalInventoryState | undefined,
  movementDeltaByLocation: Map<number, Decimal>,
  locationId: number
) {
  let inferred = repairQuantity(
    (checkpointState?.quantity ?? new Decimal(0)).minus(movementDeltaByLocation.get(locationId) ?? new Decimal(0))
  );
  if (inferred.abs().lte(QTY_TOLERANCE)) inferred = new Decimal(0);
  return inferred;
}

export function calculateMovementDeltas(
  itemMovements: HistoricalSalesRepairMovement[],
  normalizedItemMovements: HistoricalSalesRepairMovement[]
) {
  const movementDeltaByLocation = new Map<number, Decimal>();
  for (const movement of itemMovements) {
    movementDeltaByLocation.set(
      movement.locationId,
      repairQuantity(
        (movementDeltaByLocation.get(movement.locationId) ?? new Decimal(0)).plus(d(movement.quantityDelta))
      )
    );
  }
  const normalizedMovementDeltaByLocation = new Map<number, Decimal>();
  for (const movement of normalizedItemMovements) {
    normalizedMovementDeltaByLocation.set(
      movement.locationId,
      repairQuantity(
        (normalizedMovementDeltaByLocation.get(movement.locationId) ?? new Decimal(0)).plus(d(movement.quantityDelta))
      )
    );
  }
  return { movementDeltaByLocation, normalizedMovementDeltaByLocation };
}
