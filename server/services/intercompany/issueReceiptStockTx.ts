// Extracted from ./postLinkedContainerSale.ts
import { and, eq } from "drizzle-orm";
import { inventory } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { MoneyDecimal } from "../../lib/money";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";
import { type EditIdentity } from "./tradeSync";
import { defined } from "@shared/defined";

export async function issueReceiptStockTx(
  tx: DbTransaction,
  proof: Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>,
  saleId: number,
  day: string,
  actor: EditIdentity
) {
  const { receipt, items, images } = proof;
  const adapter = createDatabaseStockMovementAdapter();
  const movementIds: number[] = [];
  for (const row of items) {
    const image = defined(images.get(row.stockItemId), `receipt stock image ${row.stockItemId}`);
    const removed = await reverseInventoryByExactValue(
      tx,
      receipt.locationId,
      row.stockItemId,
      Number(row.quantity),
      row.valueMoved,
      receipt.destinationCompanyId,
      "intercompany-linked-container-sale",
      saleId
    );
    const [remaining] = await tx
      .select()
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, receipt.destinationCompanyId),
          eq(inventory.locationId, receipt.locationId),
          eq(inventory.stockItemId, row.stockItemId)
        )
      );
    if (
      !removed ||
      !new MoneyDecimal(removed.valueDelta).eq(new MoneyDecimal(row.valueMoved).negated()) ||
      !remaining ||
      !new MoneyDecimal(remaining.quantity).eq(image.before.quantity) ||
      !new MoneyDecimal(remaining.totalValue).eq(image.before.totalValue)
    )
      throw new Error("Sale stock relief does not equal the verified original receipt quantity and value");
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: receipt.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "issue",
        fromLocationId: receipt.locationId,
        quantity: row.quantity,
        unitCost: new MoneyDecimal(row.valueMoved).div(row.quantity).toFixed(6),
        occurredAt: day + "T12:00:00.000Z",
        allowNegativeStock: false,
        source: {
          sourceType: "intercompany-linked-container-sale",
          sourceId: String(saleId),
          idempotencyKey: "ic-linked-sale:" + saleId + ":" + row.stockItemId,
        },
        actor: { userId: actor.actorUserId, reason: "Sell complete verified destination receipt" },
      },
      adapter
    );
    if (
      movement.idempotent ||
      movement.movements.length !== 1 ||
      !new MoneyDecimal(movement.value).toDecimalPlaces(2).eq(row.valueMoved)
    )
      throw new Error("Linked sale canonical stock issue does not match receipt value");
    movementIds.push(movement.movements[0].id);
  }
  return movementIds;
}
