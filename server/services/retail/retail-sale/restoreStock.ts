// Extracted from ./retailSaleService.ts
import { and, eq, inArray } from "drizzle-orm";
import { retailPosSaleItems } from "@shared/schema";
import {
  lockInventoryRowExact,
  nextAverageCost,
  setInventoryQuantity,
  type RetailTransaction,
} from "../retailStockLedger";
import { type RetailStockValueTracker } from "../retailInventoryJournal";
import { returnSackPosStockTx, restoreLegacyReturnAlongsideSacksTx } from "../retailSackPosReturnTx";
import { nextRetailReturnQuantity } from "../retailStockMath";
import { toNumber } from "./retailSaleServiceLoadSaleResponse";

export async function lockReturnItems(tx: RetailTransaction, companyId: number, saleId: number, saleItemIds: number[]) {
  return tx
    .select({
      id: retailPosSaleItems.id,
      variantId: retailPosSaleItems.variantId,
      quantity: retailPosSaleItems.quantity,
      returnedQuantity: retailPosSaleItems.returnedQuantity,
      unitPrice: retailPosSaleItems.unitPrice,
      grossUnitPrice: retailPosSaleItems.grossUnitPrice,
      taxAmount: retailPosSaleItems.taxAmount,
      unitCost: retailPosSaleItems.unitCost,
    })
    .from(retailPosSaleItems)
    .where(
      and(
        inArray(retailPosSaleItems.id, saleItemIds),
        eq(retailPosSaleItems.saleId, saleId),
        eq(retailPosSaleItems.companyId, companyId)
      )
    )
    .orderBy(retailPosSaleItems.id)
    .for("update");
}

type ReturnItem = Awaited<ReturnType<typeof lockReturnItems>>[number];
type ReturnStockInput = {
  saleId: number;
  companyId: number;
  locationId: number;
  quantity: number;
  restock: boolean;
  stockValue: RetailStockValueTracker;
};
export async function restoreStock(tx: RetailTransaction, saleItem: ReturnItem, line: ReturnStockInput) {
  const { companyId, saleId, locationId, quantity, restock, stockValue } = line;
  const saleItemId = saleItem.id;
  const exactStock = await lockInventoryRowExact(tx, companyId, saleItem.variantId, locationId);
  const stock = { quantity: toNumber(exactStock.quantity), averageCost: toNumber(exactStock.averageCost) };
  const tracked = await returnSackPosStockTx(tx, {
    companyId,
    saleId,
    saleItemId,
    variantId: saleItem.variantId,
    locationId: locationId,
    sold: saleItem.quantity,
    alreadyReturned: saleItem.returnedQuantity,
    unitCost: saleItem.unitCost,
    quantity,
    restock,
    stock: exactStock,
  });
  // Damaged/non-sellable goods are financially returned, but never reintroduced
  // into available stock. Keep the original COGS expense for written-off goods.
  let after: number | string =
    tracked?.after ?? (restock ? nextRetailReturnQuantity(stock.quantity, quantity) : stock.quantity);
  if (tracked && restock) {
    stockValue.adjustSackReturnDelta?.(
      { variantId: saleItem.variantId, locationId: locationId },
      tracked.projectionAdjustment
    );
  } else if (restock) {
    const legacyAfter = await restoreLegacyReturnAlongsideSacksTx(tx, {
      companyId,
      variantId: saleItem.variantId,
      locationId: locationId,
      quantity,
      unitCost: saleItem.unitCost,
      stock: exactStock,
    });
    if (legacyAfter !== null) after = legacyAfter;
    else {
      await setInventoryQuantity(
        tx,
        companyId,
        saleItem.variantId,
        locationId,
        after,
        nextAverageCost(stock.quantity, stock.averageCost, quantity, toNumber(saleItem.unitCost))
      );
    }
  }
  return { after, tracked, exactStock, stock };
}
