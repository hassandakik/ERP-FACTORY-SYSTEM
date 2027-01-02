import type { DbTransaction } from "../../../db";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { canonicalStockMovementAdapter } from "./canonicalStockMovementAdapter";

interface BaleStockReceipt {
  companyId: number;
  locationId: number;
  /** The kind of entry the bales came from, as the movement journal names it. */
  sourceType: "factory-stock-entry" | "factory-bale-import";
  baleIds: number[];
  /** Bales received per ERP stock item. */
  quantities: ReadonlyMap<number, { qty: number }>;
}

/**
 * Receives new bales into the ERP stock mirror and journals the movement in the
 * same transaction, at the rate the mirror receives (0).
 *
 * A batch of bales has no header row of its own, so the journal keys its
 * evidence on the smallest bale id of the batch. That is unique to the batch
 * and stable afterwards, because bale ids are never reused.
 */
export async function receiveBaleStockTx(tx: DbTransaction, receipt: BaleStockReceipt) {
  const { companyId, locationId, sourceType, baleIds, quantities } = receipt;
  if (baleIds.length === 0) return;
  const batchKey = String(baleIds.reduce((smallest, id) => Math.min(smallest, id)));

  for (const [stockItemId, { qty }] of quantities) {
    await adjustInventory(tx, locationId, stockItemId, qty, companyId, 0);
    await postStockMovementTx(
      tx,
      {
        companyId,
        stockItemId,
        kind: "receipt",
        quantity: String(qty),
        unitCost: "0",
        toLocationId: locationId,
        occurredAt: new Date().toISOString(),
        source: {
          sourceType,
          sourceId: batchKey,
          idempotencyKey: `${sourceType}:${batchKey}:${stockItemId}`,
        },
        allowNegativeStock: true,
      },
      canonicalStockMovementAdapter
    );
  }
}
