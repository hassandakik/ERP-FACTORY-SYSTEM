import { db } from "../../db";
import { lockSackPosCompanyTx } from "../retail/retailSackPosStockTx";
import { beginStockReceipt } from "./retailStockReceipt";
import { lockInventoryRow, nextAverageCost, setInventoryQuantity, addMovement } from "../retail/retailStockLedger";
import { trackRetailStockValueTx, RETAIL_GRNI_ACCOUNT } from "../retail/retailInventoryJournal";
import { writeOrdinarySackStockTx } from "../retail/ordinarySackStockTx";
import { lineAmount } from "../../lib/money";

interface ReceiveRetailStockInput {
  companyId: number;
  body: {
    idempotencyKey: string;
    variantId: number;
    locationId: number;
    quantity: number;
    unitCost?: number | undefined;
    reference?: string | undefined;
    notes?: string | undefined;
  };
  userId: string;
  unitCost: number;
  requestUsername: string | undefined;
}

export function receiveRetailStock({ companyId, body, userId, unitCost, requestUsername }: ReceiveRetailStockInput) {
  return db.transaction(async (tx) => {
    await lockSackPosCompanyTx(tx, companyId);
    const [operation] = await beginStockReceipt(tx, companyId, body, userId, unitCost);
    if (!operation) return { replayed: true };
    const stock = await lockInventoryRow(tx, companyId, body.variantId, body.locationId);
    // Wave 17 (D): the value received is journalled once the Retail inventory opening is applied.
    const stockValue = await trackRetailStockValueTx(tx, companyId, [
      { variantId: body.variantId, locationId: body.locationId },
    ]);
    const after = stock.quantity + body.quantity;
    const averageCost = nextAverageCost(stock.quantity, stock.averageCost, body.quantity, unitCost);
    const tracked = await writeOrdinarySackStockTx(tx, {
      companyId,
      kind: "adjust",
      target: after,
      variantId: body.variantId,
      locationId: body.locationId,
      actor: { userId, username: requestUsername },
      eventKey: "receive-stock:" + operation.id,
      tracker: stockValue,
      gainCost: String(unitCost),
    });
    if (!tracked) await setInventoryQuantity(tx, companyId, body.variantId, body.locationId, after, averageCost);
    await addMovement(tx, {
      companyId,
      variantId: body.variantId,
      locationId: body.locationId,
      movementType: "receive",
      quantityDelta: body.quantity,
      before: stock.quantity,
      after,
      eventKey: `receive:${operation.id}`,
      referenceType: "retail_receive",
      referenceId: operation.id,
      createdBy: userId,
      metadata: {
        ...(tracked ? { sackStock: tracked.allocation } : {}),
        reason: body.notes || "Stock received",
        reference: body.reference ?? null,
        unitCost,
      },
    });
    const receivedValue = lineAmount(body.quantity, unitCost);
    await stockValue.post({
      kind: "receipt",
      sourceId: operation.id,
      description: `Retail stock receipt #${operation.id}`,
      actor: { userId, username: requestUsername ?? null },
      contra: [
        {
          accountCode: RETAIL_GRNI_ACCOUNT,
          amount: receivedValue.negated(),
          narration: `Retail stock receipt #${operation.id} · received not invoiced`,
        },
      ],
    });
    return { replayed: false, operationId: operation.id, quantity: after };
  });
}
