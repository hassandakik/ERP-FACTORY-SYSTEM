import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailPosSaleItems, retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { emptyQuery, positiveIntParam, type RequestSchemas } from "../../lib/validateRequest";
import { lineAmount, toMoney } from "../../lib/money";
import { addMovement, lockInventoryRowExact, nextAverageCost, setInventoryQuantity } from "../retail/retailStockLedger";
import { trackRetailStockValueTx } from "../retail/retailInventoryJournal";
import { returnSackPosStockTx, restoreLegacyReturnAlongsideSacksTx } from "../retail/retailSackPosReturnTx";

const idempotencyKeySchema = z.string().trim().min(8).max(191);

export const cancelInput = {
  params: z.strictObject({ saleId: positiveIntParam }),
  query: emptyQuery,
  body: z.strictObject({
    locationId: z.coerce.number().int().positive(),
    idempotencyKey: idempotencyKeySchema,
    shiftId: z.coerce.number().int().positive().optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  }),
} satisfies RequestSchemas;

export function toNumber(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function restoreCanceledSaleItemTx(
  tx: DbTransaction,
  item: Pick<typeof retailPosSaleItems.$inferSelect, "id" | "variantId" | "quantity" | "returnedQuantity" | "unitCost">,
  quantityToRestore: number,
  context: CancellationStockContext
) {
  const { companyId, saleId, locationId, stockValue, operationId, userId, reason } = context;
  const exactStock = await lockInventoryRowExact(tx, companyId, item.variantId, locationId);
  const stock = { quantity: toNumber(exactStock.quantity), averageCost: toNumber(exactStock.averageCost) };
  const tracked = await returnSackPosStockTx(tx, {
    companyId,
    saleId,
    saleItemId: item.id,
    variantId: item.variantId,
    locationId: locationId,
    sold: item.quantity,
    alreadyReturned: item.returnedQuantity,
    unitCost: item.unitCost,
    quantity: quantityToRestore,
    restock: true,
    stock: exactStock,
  });

  let after: number | string = tracked?.after ?? stock.quantity + quantityToRestore;
  if (tracked) {
    stockValue.adjustSackReturnDelta?.(
      { variantId: item.variantId, locationId: locationId },
      tracked.projectionAdjustment
    );
  } else {
    const legacyAfter = await restoreLegacyReturnAlongsideSacksTx(tx, {
      companyId,
      variantId: item.variantId,
      locationId: locationId,
      quantity: quantityToRestore,
      unitCost: item.unitCost,
      stock: exactStock,
    });
    if (legacyAfter !== null) after = legacyAfter;
    else
      await setInventoryQuantity(
        tx,
        companyId,
        item.variantId,
        locationId,
        after,
        nextAverageCost(stock.quantity, stock.averageCost, quantityToRestore, toNumber(item.unitCost))
      );
  }
  await addMovement(tx, {
    companyId,
    variantId: item.variantId,
    locationId: locationId,
    movementType: "cancellation",
    quantityDelta: quantityToRestore,
    before: tracked ? exactStock.quantity : stock.quantity,
    after,
    eventKey: `cancellation:${operationId}:${item.id}`,
    referenceType: "retail_pos_sale",
    referenceId: saleId,
    createdBy: userId,
    metadata: {
      saleItemId: item.id,
      reason: reason ?? null,
      returnedQuantity: quantityToRestore,
      restocked: true,
      ...(tracked ? { sackReturnAllocation: tracked.evidence } : {}),
    },
  });
  return tracked?.costValue ?? lineAmount(quantityToRestore, item.unitCost);
}

export async function verifyCancellationReplay(
  tx: DbTransaction,
  companyId: number,
  saleId: number,
  idempotencyKey: string
) {
  const [prior] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, idempotencyKey))
    )
    .limit(1);
  if (!prior || prior.operationType !== "cancellation" || prior.referenceId !== String(saleId))
    throw Error("Cancellation request ID already used for a different operation");
}

type CancellationStockContext = {
  companyId: number;
  saleId: number;
  locationId: number;
  stockValue: Awaited<ReturnType<typeof trackRetailStockValueTx>>;
  operationId: number;
  userId: string;
  reason?: string | null;
};

export function cancellationGrossUnitPrice(
  item: Pick<typeof retailPosSaleItems.$inferSelect, "grossUnitPrice" | "unitPrice">
) {
  const gross = toMoney(item.grossUnitPrice);
  return gross.gt(0) ? gross : toMoney(item.unitPrice);
}
