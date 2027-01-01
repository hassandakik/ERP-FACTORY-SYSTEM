/**
 * Silent stock transfer (Settings > Data Tools): move stock between two locations of a
 * company without a voucher, conserving value and writing the canonical stock movements
 * and the shortage-settlement journal.
 *
 * Moved out of server/routes/import/silent-transfer.ts (audit item 4.2); the route parses
 * the request, authorizes it (body-id ownership) and maps errors to HTTP.
 */
import { companyBusinessDayOf } from "../accounting/companyBusinessDate";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type Decimal from "decimal.js";
import { inventory } from "@shared/schema";
import { db } from "../../db";
import { inventoryQuantity, toInventoryDecimal } from "../../lib/inventoryMath";
import { parseMoneyInput } from "../../lib/money";
import { postInventoryMovementJournalTx } from "../accounting/perpetualInventory/inventoryMovementJournal";
import { assertNoBaleMirrorMovementTx } from "../accounting/perpetualInventory/cutoverRefusal";
import { moveTransferLegConservedTx } from "./conservedStockTransfer";
import { createDatabaseStockMovementAdapter } from "./databaseStockMovementAdapter";
import { postStockMovementTx } from "./stockMovementIntegrityService";
import { sumDecimals } from "./value-exact-reversal/valueExactReversal";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

/** One requested line, as echoed back from the parse step; invalid lines are skipped. */
export interface SilentTransferLine {
  stockItemId?: number | string | null;
  quantity?: number | string | null;
  averageRate?: number | string | null;
}

export interface SilentTransferInput {
  companyId: number;
  sourceLocationId: number;
  destinationLocationId: number;
  items: SilentTransferLine[];
}

/**
 * Apply the transfer in one transaction. The caller has already checked that both
 * locations and every stock item belong to `companyId`. A factory bale-mirror item
 * makes assertNoBaleMirrorMovementTx throw (see sendBaleMirrorMovementRefusal).
 */
export async function applySilentTransfer(input: SilentTransferInput): Promise<{ itemsTransferred: number }> {
  const { companyId, sourceLocationId, destinationLocationId, items } = input;
  const operationId = randomUUID();
  const occurredAt = new Date().toISOString();
  let applied = 0;

  await db.transaction(async (tx) => {
    // Wave 11: a factory bale-mirror item is moved in the factory after the cut-over.
    await assertNoBaleMirrorMovementTx(
      tx,
      companyId,
      items.map((item) => item?.stockItemId),
      "silent-transfer"
    );
    const deltas: Decimal[] = [];
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const parsedQty = parseMoneyInput(item.quantity);
      if (!parsedQty) continue;
      const qty = Number(inventoryQuantity(parsedQty));
      if (qty <= 0) continue;

      const stockItemId = parseInt(String(item.stockItemId));
      if (!Number.isInteger(stockItemId) || stockItemId <= 0) continue;

      const [sourceInventory] = await tx
        .select({ averageRate: inventory.averageRate })
        .from(inventory)
        .where(and(eq(inventory.stockItemId, stockItemId), eq(inventory.locationId, sourceLocationId)))
        .limit(1);
      // The source's own average rate; the client's figure only when the source has none.
      const parsedFallbackRate = parseMoneyInput(item.averageRate || "0");
      const fallbackRate = parsedFallbackRate && parsedFallbackRate.gte(0) ? parsedFallbackRate.toNumber() : 0;
      const rate = sourceInventory?.averageRate
        ? Math.max(toInventoryDecimal(sourceInventory.averageRate).toNumber(), 0)
        : fallbackRate;

      // Wave 11: the destination receives exactly the value the source
      // relieved, so the company's stock value is conserved.
      const moved = await moveTransferLegConservedTx(tx, {
        companyId,
        sourceLocationId,
        destinationLocationId,
        stockItemId,
        quantity: qty,
        fallbackRate: rate,
      });
      deltas.push(moved.sourceDelta, moved.destinationDelta);
      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId,
          kind: "transfer",
          quantity: inventoryQuantity(qty),
          unitCost: moved.rate.toString(),
          fromLocationId: sourceLocationId,
          toLocationId: destinationLocationId,
          occurredAt,
          source: {
            sourceType: "silent_transfer_import",
            sourceId: operationId,
            idempotencyKey: `silent-transfer:${companyId}:${operationId}:${index}:${stockItemId}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
      applied++;
    }
    // A shortage settled at the destination is the only source of a net.
    await postInventoryMovementJournalTx(tx, {
      companyId,
      sourceType: "silent-transfer",
      sourceId: operationId,
      date: await companyBusinessDayOf(companyId, occurredAt, tx),
      reference: `Silent transfer ${operationId.slice(0, 8)}`,
      lines: [{ valueDelta: sumDecimals(deltas).toFixed(2) }],
      offsetAccountCode: "COGS",
      narration: "Silent transfer shortage settlement",
      locationId: destinationLocationId,
    });
  });

  return { itemsTransferred: applied };
}
