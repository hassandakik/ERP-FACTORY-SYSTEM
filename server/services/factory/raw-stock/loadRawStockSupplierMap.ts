import type Decimal from "decimal.js";
import { ZERO, type SupplierStock } from "../../../routes/factory/raw-stock/rawStockReceiptRoutesTypes";

export function accumulatePreviousCost(
  existing: SupplierStock,
  received: Decimal,
  costPerKg: Decimal,
  costPerKgUsd: Decimal,
  used: Decimal
) {
  const prevTotalCost = existing._totalReceived.times(existing._avgCostPerKg);
  const newTotalCost = received.times(costPerKg);
  const prevTotalCostUsd = existing._totalReceived.times(existing._avgCostPerKgUsd);
  const newTotalCostUsd = received.times(costPerKgUsd);
  existing._totalReceived = existing._totalReceived.plus(received);
  existing._totalUsed = existing._totalUsed.plus(used);
  existing._avgCostPerKg = existing._totalReceived.gt(0)
    ? prevTotalCost.plus(newTotalCost).div(existing._totalReceived)
    : ZERO;
  existing._avgCostPerKgUsd = existing._totalReceived.gt(0)
    ? prevTotalCostUsd.plus(newTotalCostUsd).div(existing._totalReceived)
    : ZERO;
}
