import { and, eq } from "drizzle-orm";
import { inventory } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { reverseInventoryByExactValue } from "../../../inventoryHelper";
import { toMoney } from "../../../lib/money";
import { postInventoryMovementJournalTx } from "../../accounting/perpetualInventory/inventoryMovementJournal";
import { createDatabaseStockMovementAdapter } from "../databaseStockMovementAdapter";
import { postStockMovementTx } from "../stockMovementIntegrityService";
import type { CorrectionActor } from "./bookSaleCost";

export interface MissingCost {
  companyId: number;
  locationId: number;
  stockItemIds: number[];
  rate: string;
  date: string;
}

const adapter = createDatabaseStockMovementAdapter();

/** The stock history shows the goods leaving without a cost and coming back with one: no quantity changes. */
async function recordMovements(
  tx: DbTransaction,
  missing: MissingCost,
  stock: { stockItemId: number; quantity: string },
  actor: CorrectionActor
) {
  const sourceId = `${missing.locationId}:${stock.stockItemId}`;
  const legs = [
    { leg: "out", unitCost: "0", place: { fromLocationId: missing.locationId } },
    { leg: "in", unitCost: missing.rate, place: { toLocationId: missing.locationId } },
  ];
  for (const { leg, unitCost, place } of legs) {
    await postStockMovementTx(
      tx,
      {
        companyId: missing.companyId,
        ...stock,
        kind: "adjustment",
        unitCost,
        ...place,
        occurredAt: new Date().toISOString(),
        source: {
          sourceType: "stock_cost_correction",
          sourceId,
          idempotencyKey: `stock-cost-correction:${missing.companyId}:${sourceId}:${leg}`,
        },
        actor,
        allowNegativeStock: true,
      },
      adapter
    );
  }
}

/** Values stock that is held without any cost. A row that is empty or already has a cost is left alone. */
export async function setMissingStockCostTx(tx: DbTransaction, missing: MissingCost, actor: CorrectionActor) {
  const { companyId, locationId } = missing;
  let valued = 0;
  for (const stockItemId of missing.stockItemIds) {
    const [row] = await tx
      .select()
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          eq(inventory.locationId, locationId),
          eq(inventory.stockItemId, stockItemId)
        )
      )
      .for("update");
    if (!row || !toMoney(row.quantity).gt(0) || !toMoney(row.totalValue).isZero()) continue;
    const value = toMoney(row.quantity).times(missing.rate).toFixed(2);
    // No quantity moves: taking out a negative value gives the row its cost.
    await reverseInventoryByExactValue(tx, locationId, stockItemId, 0, toMoney(value).negated().toFixed(2), companyId);
    await recordMovements(tx, missing, { stockItemId, quantity: toMoney(row.quantity).toFixed() }, actor);
    await postInventoryMovementJournalTx(tx, {
      companyId,
      sourceType: "cost-correction",
      sourceId: `${locationId}:${stockItemId}`,
      date: missing.date,
      reference: `item ${stockItemId}`,
      lines: [{ stockItemId, locationId, valueDelta: value, quantityDelta: "0" }],
      offsetAccountCode: "INVENTORY_REVALUATION",
      narration: "Missing stock cost entered",
      actor,
      locationId,
    });
    valued += 1;
  }
  return valued;
}
