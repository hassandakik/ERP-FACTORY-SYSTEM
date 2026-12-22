// Extracted from ./updateStockAdjustment.ts
import { adjustmentIssueCost } from "./adjustmentIssueCost";
import Decimal from "decimal.js";
import { type DbTransaction } from "../../db";
import { multiplyInventoryValues, toInventoryDecimal } from "../../lib/inventoryMath";
import { adjustInventory } from "../../inventoryHelper";
import { lockInventoryRow } from "../inventoryRowLock";

export async function issueAdditionalStockTx(
  tx: DbTransaction,
  issueQty: Decimal,
  source: { stockItemId: number; locationId: number; companyId: number; voucherId: number; hasInventory: boolean }
) {
  const { locationId } = source;
  const row = source.hasInventory ? await lockInventoryRow(tx, locationId, source.stockItemId) : null;
  const { rate: extraRate, incomingRate } = await adjustmentIssueCost(tx, source.stockItemId, row);
  const issued = await adjustInventory(
    tx,
    locationId,
    source.stockItemId,
    issueQty.negated().toNumber(),
    source.companyId,
    incomingRate,
    "Stock Adjustment",
    source.voucherId
  );
  return { delta: toInventoryDecimal(issued.valueDelta), value: multiplyInventoryValues(issueQty, extraRate) };
}
