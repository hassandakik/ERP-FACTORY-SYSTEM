/**
 * server/services/pos/edit/rebuildSaleItems.ts
 *
 * PHASE 20 structural split — moved from server/routes/pos/posEditSaleRoutes.ts.
 */
import type { DbTransaction } from "../../../db";
import { salesItems, inventory, stockItemLocationPrices } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { adjustInventory } from "../../../inventoryHelper";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { POS_INTERNAL_TOTAL_SALES_OVERRIDE } from "./posEditInternalSymbols";
import type { PosEditSaleItemInput, SalesItemRow } from "./posEditSaleTypes";
const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import type Decimal from "decimal.js";
import { MoneyDecimal } from "../../../lib/money";
import { relievedValue } from "../../accounting/perpetualInventory/saleCogs";

export interface RebuildSaleItemsResult {
  grandTotal: number;
  totalSupplierCostEdit: number;
  totalQtySoldEdit: number;
  /** The exact value the rebuilt sale took out of inventory (its COGS). */
  relieved: Decimal;
  /** Relief from only the stock lines newly issued by this edit. */
  newlyRelieved: Decimal;
}

export async function rebuildSaleItems(tx: DbTransaction, params: RebuildSaleParams): Promise<RebuildSaleItemsResult> {
  const {
    voucherId,
    targetLocationId,
    items,
    oldItemsMap,
    canSellNegativeStock,
    companyId,
    canonicalRevision,
    useExactErpCost = false,
    preservedItems,
  } = params;

  const sortedNewItems = [...items].sort(
    (a: { stockItemId: number }, b: { stockItemId: number }) => a.stockItemId - b.stockItemId
  );
  let grandTotal = toInventoryDecimal(0);
  let totalSupplierCostEdit = toInventoryDecimal(0);
  let relieved: Decimal = new MoneyDecimal(0);
  let newlyRelieved: Decimal = new MoneyDecimal(0);
  let totalQtySoldEdit = toInventoryDecimal(0);
  const issueOrdinalByStockItem = new Map<number, number>();

  for (const item of sortedNewItems) {
    const { id, stockItemId, quantity, sellingPrice } = item;
    const { sellQty, effectiveSellingPrice, totalSales } = buildTotalSales(quantity, sellingPrice, item);

    const preserved = preservedItems?.get(item);
    if (preserved) {
      const exactRelief = await updatePreservedLine(tx, voucherId, preserved, {
        sellQty,
        effectiveSellingPrice,
        totalSales,
      });
      relieved = relieved.plus(exactRelief);
      grandTotal = addInventoryValues(grandTotal, totalSales);
      totalSupplierCostEdit = addInventoryValues(totalSupplierCostEdit, exactRelief);
      totalQtySoldEdit = addInventoryValues(totalQtySoldEdit, sellQty);
      continue;
    }

    const inventoryRecord = await readSaleInventory(tx, targetLocationId, stockItemId);
    const currentQty = toInventoryDecimal(inventoryRecord?.quantity);
    if (currentQty.lessThan(sellQty) && !canSellNegativeStock) {
      throw new Error(
        `Insufficient stock for item ${stockItemId}. Available: ${currentQty.toString()}, Requested: ${sellQty.toString()}`
      );
    }
    const resolveOldItem = () => id !== undefined && id > 0 ? oldItemsMap.get(id) : null;
    const oldItem = resolveOldItem();
    const resolveOldUseExactErp = () => (oldItem && (!useExactErpCost || oldItem.stockItemId === stockItemId) ? oldItem.costPrice : null) ??
    inventoryRecord?.averageRate;
    const costPrice = toInventoryDecimal(
      resolveOldUseExactErp()
    );
    const { issued, configuredPrice } = await loadIssued({
      tx,
      stockItemId,
      targetLocationId,
      sellQty,
      companyId,
      voucherId,
    });
    const exactRelief = relievedValue(issued);
    // For ERP, use the same exact cost for the sale's profit, inventory
    // evidence and COGS. Supplier-partner commercial costing is unchanged.
    const totalCost = useExactErpCost ? exactRelief : multiplyInventoryValues(sellQty, costPrice);
    const bookedCostPrice = useExactErpCost && !sellQty.isZero() ? exactRelief.abs().dividedBy(sellQty) : costPrice;
    const profit = subtractInventoryValues(totalSales, totalCost);
    const resolveConfiguredPrice = () => configuredPrice.isPositive() ? inventoryUnitCost(configuredPrice) : null;
    await tx.insert(salesItems).values({
      voucherId,
      stockItemId,
      quantity: inventoryQuantity(sellQty),
      sellingPrice: inventoryUnitCost(effectiveSellingPrice),
      costPrice: inventoryUnitCost(bookedCostPrice),
      totalSales: inventoryMoney(totalSales),
      totalCost: inventoryMoney(totalCost),
      profit: inventoryMoney(profit),
      configuredPrice: resolveConfiguredPrice(),
      // Wave 11: the exact value the issue relieved, what a reversal restores.
      valueMoved: inventoryMoney(exactRelief),
    });
    relieved = relieved.plus(exactRelief);
    newlyRelieved = newlyRelieved.plus(exactRelief);

    if (canonicalRevision !== undefined && !sellQty.isZero()) {
      const issueOrdinal = (issueOrdinalByStockItem.get(stockItemId) ?? 0) + 1;
      issueOrdinalByStockItem.set(stockItemId, issueOrdinal);
      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId,
          kind: "issue",
          quantity: inventoryQuantity(sellQty),
          unitCost: inventoryUnitCost(bookedCostPrice),
          fromLocationId: targetLocationId,
          occurredAt: new Date().toISOString(),
          source: {
            sourceType: "pos-sale",
            sourceId: String(voucherId),
            idempotencyKey: `pos-sale:${voucherId}:rev${canonicalRevision}:issue:${stockItemId}:line:${issueOrdinal}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }

    grandTotal = addInventoryValues(grandTotal, totalSales);
    totalSupplierCostEdit = addInventoryValues(totalSupplierCostEdit, totalCost);
    totalQtySoldEdit = addInventoryValues(totalQtySoldEdit, sellQty);
  }

  return {
    grandTotal: grandTotal.toNumber(),
    totalSupplierCostEdit: totalSupplierCostEdit.toNumber(),
    totalQtySoldEdit: totalQtySoldEdit.toNumber(),
    relieved,
    newlyRelieved,
  };
}

async function loadIssued({
  tx,
  stockItemId,
  targetLocationId,
  sellQty,
  companyId,
  voucherId,
}: {
  tx: DbTransaction;
  stockItemId: number;
  targetLocationId: number;
  sellQty: Decimal;
  companyId: number;
  voucherId: number;
}) {
  const [editLocPrice] = await tx
    .select()
    .from(stockItemLocationPrices)
    .where(
      and(
        eq(stockItemLocationPrices.stockItemId, stockItemId),
        eq(stockItemLocationPrices.locationId, targetLocationId)
      )
    )
    .limit(1);
  const configuredPrice = toInventoryDecimal(editLocPrice?.sellingPrice);

  const issued = await adjustInventory(
    tx,
    targetLocationId,
    stockItemId,
    sellQty.negated().toNumber(),
    companyId,
    undefined,
    "pos-sale",
    voucherId
  );
  return { issued, configuredPrice };
}

function buildTotalSales(
  quantity: string | number | null | undefined,
  sellingPrice: string | number | null | undefined,
  item: PosEditSaleItemInput
) {
  const sellQty = toInventoryDecimal(quantity);
  const effectiveSellingPrice = toInventoryDecimal(sellingPrice);

  const totalSales =
    item[POS_INTERNAL_TOTAL_SALES_OVERRIDE] === true && item.totalSales !== undefined && item.totalSales !== null
      ? toInventoryDecimal(item.totalSales)
      : multiplyInventoryValues(sellQty, effectiveSellingPrice);
  return { sellQty, effectiveSellingPrice, totalSales };
}

type RebuildSaleParams = {
  voucherId: number;
  targetLocationId: number;
  items: PosEditSaleItemInput[];
  oldItemsMap: Map<number, SalesItemRow>;
  canSellNegativeStock: boolean;
  companyId: number;
  canonicalRevision?: number;
  useExactErpCost?: boolean;
  preservedItems?: ReadonlyMap<PosEditSaleItemInput, SalesItemRow>;
};
async function updatePreservedLine(
  tx: DbTransaction,
  voucherId: number,
  preserved: SalesItemRow,
  { sellQty, effectiveSellingPrice, totalSales }: ReturnType<typeof buildTotalSales>
) {
  const exactRelief = toInventoryDecimal(preserved.valueMoved);
  const costPrice = sellQty.isZero() ? toInventoryDecimal(preserved.costPrice) : exactRelief.dividedBy(sellQty);
  await tx
    .update(salesItems)
    .set({
      sellingPrice: inventoryUnitCost(effectiveSellingPrice),
      totalSales: inventoryMoney(totalSales),
      costPrice: inventoryUnitCost(costPrice),
      totalCost: inventoryMoney(exactRelief),
      profit: inventoryMoney(subtractInventoryValues(totalSales, exactRelief)),
    })
    .where(and(eq(salesItems.id, preserved.id), eq(salesItems.voucherId, voucherId)));
  return exactRelief;
}
async function readSaleInventory(tx: DbTransaction, targetLocationId: number, stockItemId: number) {
  const [inventoryRecord] = await tx
    .select()
    .from(inventory)
    .where(and(eq(inventory.locationId, targetLocationId), eq(inventory.stockItemId, stockItemId)))
    .limit(1);

  return inventoryRecord;
}
