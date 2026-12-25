import type Decimal from "decimal.js";
import {
  type HistoricalForwardReplayState,
  type HistoricalInventoryState,
  historicalInventoryKey,
  repairQuantity,
  repairRate,
  repairMoney,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { MONEY_TOLERANCE } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { stateForZeroOpening, historicalInventoryStatesEqual } from "./historicalSalesCostRepairRecovery";

export function compareReplayToCheckpoint({
  fallbackLocationIds,
  companyId,
  stockItemId,
  replayStates,
  openingRate,
  checkpointStates,
}: {
  fallbackLocationIds: Set<number>;
  companyId: number;
  stockItemId: number;
  replayStates: Map<number, HistoricalForwardReplayState>;
  openingRate: Decimal;
  checkpointStates: Map<string, HistoricalInventoryState>;
}) {
  let exact = true;
  let detail: string | null = null;
  for (const locationId of fallbackLocationIds) {
    const key = historicalInventoryKey(companyId, locationId, stockItemId);
    const actual = replayStates.get(locationId)?.inventory ?? stateForZeroOpening(openingRate);
    const expected = checkpointStates.get(key);
    if (expected) {
      if (!historicalInventoryStatesEqual(actual, expected)) {
        exact = false;
        detail =
          "location " +
          locationId +
          " expected " +
          repairQuantity(expected.quantity).toFixed(3) +
          "|" +
          repairRate(expected.averageRate).toFixed(2) +
          "|" +
          repairMoney(expected.totalValue).toFixed(2) +
          " actual " +
          repairQuantity(actual.quantity).toFixed(3) +
          "|" +
          repairRate(actual.averageRate).toFixed(2) +
          "|" +
          repairMoney(actual.totalValue).toFixed(2);
        break;
      }
    } else if (!repairQuantity(actual.quantity).isZero() || repairMoney(actual.totalValue).abs().gt(MONEY_TOLERANCE)) {
      exact = false;
      detail =
        "location " +
        locationId +
        " has no checkpoint row but replay ends " +
        repairQuantity(actual.quantity).toFixed(3) +
        "|" +
        repairRate(actual.averageRate).toFixed(2) +
        "|" +
        repairMoney(actual.totalValue).toFixed(2);
      break;
    }
  }
  return { exact, detail };
}
