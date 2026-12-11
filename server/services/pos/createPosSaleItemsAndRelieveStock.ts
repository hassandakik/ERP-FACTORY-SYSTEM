// Extracted from ./createSaleService.ts
import {
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../lib/inventoryMath";
import { stockItems, stockItemLocationPrices, salesItems } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { lockAndDeductInventoryForSaleItem } from "./deductSaleInventory";
import { MoneyDecimal } from "../../lib/money";
import type { DbTransaction } from "../../db";
import type { resolvePosSaleContext } from "./resolvePosSaleContext";
import type { createPosSaleVoucher } from "./createPosSaleVoucher";

export async function createPosSaleItemsAndRelieveStock(
  {
    inventoryValidation,
    parsedLocationId,
    canSellNegativeStock,
    currentCompanyId,
    txVoucher,
  }: Pick<
    Extract<Awaited<ReturnType<typeof resolvePosSaleContext>>, { done: false }>,
    "inventoryValidation" | "parsedLocationId" | "canSellNegativeStock" | "currentCompanyId"
  > &
    Pick<Extract<Awaited<ReturnType<typeof createPosSaleVoucher>>, { done: false }>, "txVoucher">,
  tx: DbTransaction
) {
  const txSaleItems = [];
  const issueOrdinalByStockItem = new Map<number, number>();
  let relievedTotal = new MoneyDecimal(0);

  for (const validatedItem of inventoryValidation) {
    const { item } = validatedItem;
    const issueOrdinal = (issueOrdinalByStockItem.get(item.stockItemId) ?? 0) + 1;
    issueOrdinalByStockItem.set(item.stockItemId, issueOrdinal);

    const { costPrice, relieved } = await lockAndDeductInventoryForSaleItem(
      tx,
      parsedLocationId,
      parsedLocationId,
      validatedItem,
      canSellNegativeStock,
      currentCompanyId,
      {
        sourceId: String(txVoucher.id),
        idempotencyKey: `pos-sale:${txVoucher.id}:rev0:issue:${item.stockItemId}:line:${issueOrdinal}`,
      }
    );

    relievedTotal = relievedTotal.plus(relieved);
    const [stockItem] = await tx.select().from(stockItems).where(eq(stockItems.id, item.stockItemId));

    const qty = toInventoryDecimal(item.quantity);
    const sellingPrice = toInventoryDecimal(item.rate);
    const costPriceDecimal = toInventoryDecimal(costPrice);
    const totalSales = multiplyInventoryValues(qty, sellingPrice);
    const totalCost = multiplyInventoryValues(qty, costPriceDecimal);
    const profit = subtractInventoryValues(totalSales, totalCost);

    const [locPrice] = await tx
      .select()
      .from(stockItemLocationPrices)
      .where(
        and(
          eq(stockItemLocationPrices.stockItemId, item.stockItemId),
          eq(stockItemLocationPrices.locationId, parsedLocationId)
        )
      )
      .limit(1);
    const configuredPrice = toInventoryDecimal(locPrice?.sellingPrice || stockItem?.sellingPrice);

    await tx.insert(salesItems).values({
      voucherId: txVoucher.id,
      stockItemId: item.stockItemId,
      quantity: inventoryQuantity(qty),
      sellingPrice: inventoryUnitCost(sellingPrice),
      costPrice: inventoryUnitCost(costPriceDecimal),
      totalSales: inventoryMoney(totalSales),
      totalCost: inventoryMoney(totalCost),
      profit: inventoryMoney(profit),
      configuredPrice: inventoryUnitCost(configuredPrice),
      // Wave 11: the exact value the issue relieved (the COGS journal's
      // amount), what a reversal restores. cost_price / total_cost stay the
      // sale's costing at the pre-sale average rate, a display and profit
      // figure; the sub-ledger and the ledger move by value_moved.
      valueMoved: inventoryMoney(relieved),
    });

    const profitPerUnit = subtractInventoryValues(sellingPrice, configuredPrice);
    const totalProfitVsConfigured = multiplyInventoryValues(profitPerUnit, qty);

    txSaleItems.push({
      ...item,
      stockItemName: stockItem?.name || "",
      stockItemCode: stockItem?.code || "",
      amount: inventoryMoney(totalSales),
      configuredPrice: inventoryMoney(configuredPrice),
      profitPerUnit: inventoryMoney(profitPerUnit),
      totalProfitVsConfigured: inventoryMoney(totalProfitVsConfigured),
    });
  }
  return { txSaleItems, relievedTotal };
}
