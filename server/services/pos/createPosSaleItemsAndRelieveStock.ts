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
import { and, eq, inArray } from "drizzle-orm";
import { statementChunks } from "../inventory/stock-batch/stockRowKeys";
import { lockAndDeductInventoryForSaleItems } from "./deductSaleInventory";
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
    isSpCompany,
  }: Pick<
    Extract<Awaited<ReturnType<typeof resolvePosSaleContext>>, { done: false }>,
    "inventoryValidation" | "parsedLocationId" | "canSellNegativeStock" | "currentCompanyId" | "isSpCompany"
  > &
    Pick<Extract<Awaited<ReturnType<typeof createPosSaleVoucher>>, { done: false }>, "txVoucher">,
  tx: DbTransaction
) {
  const txSaleItems = [];
  const saleLineRows: Array<typeof salesItems.$inferInsert> = [];
  const issueOrdinalByStockItem = new Map<number, number>();
  let relievedTotal = new MoneyDecimal(0);

  const stockLines = inventoryValidation.map((validatedItem) => {
    const { stockItemId } = validatedItem.item;
    const issueOrdinal = (issueOrdinalByStockItem.get(stockItemId) ?? 0) + 1;
    issueOrdinalByStockItem.set(stockItemId, issueOrdinal);
    return {
      validatedItem,
      idempotencyKey: `pos-sale:${txVoucher.id}:rev0:issue:${stockItemId}:line:${issueOrdinal}`,
    };
  });
  const issues = await lockAndDeductInventoryForSaleItems(tx, {
    locationId: parsedLocationId,
    companyId: currentCompanyId,
    lines: stockLines,
    canSellNegativeStock,
    sourceId: String(txVoucher.id),
  });
  const { itemsById, locationPrices } = await loadSaleItemPrices(tx, parsedLocationId, [
    ...issueOrdinalByStockItem.keys(),
  ]);

  for (const [index, { item }] of inventoryValidation.entries()) {
    const { costPrice, relieved } = issues[index];
    relievedTotal = relievedTotal.plus(relieved);
    const stockItem = itemsById.get(item.stockItemId);

    const qty = toInventoryDecimal(item.quantity);
    const sellingPrice = toInventoryDecimal(item.rate);
    const costPriceDecimal = !isSpCompany && qty.gt(0) ? relieved.abs().dividedBy(qty) : toInventoryDecimal(costPrice);
    const totalSales = multiplyInventoryValues(qty, sellingPrice);
    const totalCost = isSpCompany ? multiplyInventoryValues(qty, costPriceDecimal) : relieved;
    const profit = subtractInventoryValues(totalSales, totalCost);

    const configuredPrice = toInventoryDecimal(locationPrices.get(item.stockItemId) || stockItem?.sellingPrice);

    saleLineRows.push({
      voucherId: txVoucher.id,
      stockItemId: item.stockItemId,
      quantity: inventoryQuantity(qty),
      sellingPrice: inventoryUnitCost(sellingPrice),
      costPrice: inventoryUnitCost(costPriceDecimal),
      totalSales: inventoryMoney(totalSales),
      totalCost: inventoryMoney(totalCost),
      profit: inventoryMoney(profit),
      configuredPrice: inventoryUnitCost(configuredPrice),
      // The ERP sale margin and exact inventory relief use one cost amount.
      // Supplier-partner commercial costing remains unchanged.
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
  for (const rows of statementChunks(saleLineRows)) await tx.insert(salesItems).values(rows);
  return { txSaleItems, relievedTotal };
}

/** Each sold item's names and prices, and its price at the sale's location when one is set. */
async function loadSaleItemPrices(tx: DbTransaction, locationId: number, stockItemIds: number[]) {
  const items = await tx
    .select({
      id: stockItems.id,
      name: stockItems.name,
      code: stockItems.code,
      sellingPrice: stockItems.sellingPrice,
    })
    .from(stockItems)
    .where(inArray(stockItems.id, stockItemIds));
  const prices = await tx
    .select({
      stockItemId: stockItemLocationPrices.stockItemId,
      sellingPrice: stockItemLocationPrices.sellingPrice,
    })
    .from(stockItemLocationPrices)
    .where(
      and(
        inArray(stockItemLocationPrices.stockItemId, stockItemIds),
        eq(stockItemLocationPrices.locationId, locationId)
      )
    );
  return {
    itemsById: new Map(items.map((item) => [item.id, item])),
    locationPrices: new Map(prices.map((price) => [price.stockItemId, price.sellingPrice])),
  };
}
