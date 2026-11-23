// Extracted from ./registerPosImportRoutes.ts
import { HttpError } from "../lib/httpHandlers";
import { exactCfaSaleAmounts } from "@shared/posCfaMoney";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../lib/inventoryMath";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { adjustInventory } from "../inventoryHelper";
import { postStockMovementTx } from "../services/inventory/stockMovementIntegrityService";
import { inventory, salesItems, stockItemLocationPrices, type Voucher } from "@shared/schema";
import { MoneyDecimal } from "../lib/money";
import { erpRequestSourceId, postErpVoucherTx, sessionPostingActor } from "../services/accounting/erpVoucherPosting";
import { postSaleCogsTx, relievedValue } from "../services/accounting/perpetualInventory/saleCogs";
import { assertNoBaleMirrorMovementTx } from "../services/accounting/perpetualInventory/cutoverRefusal";
import { canonicalStockMovementAdapter } from "./posImportRoutesTypes";
import type { Request, Response } from "express";
import type { handlePostPosImportImportStep1 } from "./handlePostPosImportImportStep1";

export async function handlePostPosImportImportStep2(
  {
    items,
    lockedPosCurrency,
    nativeRate,
    usdTimesRate,
    locationId,
    saleDate,
    cashAccountId,
    salesRevenueAccount,
    location,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handlePostPosImportImportStep1>>, { done: false }>,
    | "items"
    | "lockedPosCurrency"
    | "nativeRate"
    | "usdTimesRate"
    | "locationId"
    | "saleDate"
    | "cashAccountId"
    | "salesRevenueAccount"
    | "location"
  >,
  req: Request,
  res: Response
) {
  let totalSales = toInventoryDecimal(0);

  // Taking the transaction's return value rather than assigning an outer
  // `let` keeps the voucher's type: TypeScript cannot see that a callback ran.
  const createdVoucher = await db.transaction(async (tx): Promise<Voucher> => {
    // Phase 22 (B): the sale posts through the central engine first (number
    // allocated there): its lines are the sale value, known from the items;
    // the stock issues and sale items below then reference the voucher.
    for (const item of items) {
      totalSales = addInventoryValues(
        totalSales,
        multiplyInventoryValues(toInventoryDecimal(item.quantity), toInventoryDecimal(item.rate))
      );
    }
    // A CFA sheet that carries its typed CFA prices posts their exact sum.
    const exactCfa = lockedPosCurrency.currency === "CFA" ? exactCfaSaleAmounts(items, nativeRate?.toFixed()) : null;
    const totalSalesAmount = exactCfa ? inventoryMoney(exactCfa.usdTotal) : inventoryMoney(totalSales);
    const nativeTransaction = (total: string) =>
      exactCfa && nativeRate
        ? { currency: "CFA", amount: exactCfa.nativeTotal, rate: nativeRate.toFixed() }
        : usdTimesRate(total);
    let relieved = new MoneyDecimal(0);
    const { voucher } = await postErpVoucherTx(tx, {
      companyId: req.session.currentCompanyId!,
      locationId,
      voucherType: "Sales",
      voucherDate: saleDate,
      description: `POS Import - ${items.length} items`,
      currency: lockedPosCurrency.currency,
      exchangeRate: lockedPosCurrency.exchangeRate,
      lines: [
        {
          ledgerAccountId: cashAccountId,
          debit: totalSalesAmount,
          transaction: nativeTransaction(totalSalesAmount),
          narration: `Cash from POS Sales - ${items.length} items`,
        },
        {
          ledgerAccountId: salesRevenueAccount.id,
          credit: totalSalesAmount,
          transaction: nativeTransaction(totalSalesAmount),
          narration: `Sales Revenue - ${items.length} items`,
        },
      ],
      source: { type: "pos-import", id: `${req.session.currentCompanyId}:${erpRequestSourceId(req)}` },
      actor: sessionPostingActor(req, "POS import"),
      metadata: { locationName: location.name },
    });
    const voucherNumber = voucher.voucherNumber;

    for (const item of items) {
      const stockItem = await storage.getStockItemByCodeOrAlias(item.barcode, req.session.currentCompanyId!);
      if (!stockItem) {
        throw new HttpError(400, `Stock item not found for barcode: ${item.barcode}`);
      }
      // Wave 11: a factory bale-mirror item is sold in the factory after the cut-over.
      await assertNoBaleMirrorMovementTx(tx, req.session.currentCompanyId!, [stockItem.id], "pos-import");

      const [inventoryRecord] = await tx
        .select()
        .from(inventory)
        .where(and(eq(inventory.stockItemId, stockItem.id), eq(inventory.locationId, locationId)))
        .limit(1);

      const quantity = toInventoryDecimal(item.quantity);
      const sellingPrice = toInventoryDecimal(item.rate);
      const costPrice = toInventoryDecimal(inventoryRecord?.averageRate);
      const itemSales = multiplyInventoryValues(quantity, sellingPrice);
      const itemCost = multiplyInventoryValues(quantity, costPrice);
      const profit = subtractInventoryValues(itemSales, itemCost);

      const [locationPrice] = await tx
        .select()
        .from(stockItemLocationPrices)
        .where(
          and(eq(stockItemLocationPrices.stockItemId, stockItem.id), eq(stockItemLocationPrices.locationId, locationId))
        )
        .limit(1);
      const configuredPrice = toInventoryDecimal(locationPrice?.sellingPrice || stockItem.sellingPrice);

      const issued = await adjustInventory(
        tx,
        locationId,
        stockItem.id,
        quantity.negated().toNumber(),
        req.session.currentCompanyId!
      );
      const [saleItem] = await tx
        .insert(salesItems)
        .values({
          voucherId: voucher.id,
          stockItemId: stockItem.id,
          quantity: inventoryQuantity(quantity),
          sellingPrice: inventoryUnitCost(sellingPrice),
          costPrice: inventoryUnitCost(costPrice),
          totalSales: inventoryMoney(itemSales),
          totalCost: inventoryMoney(itemCost),
          profit: inventoryMoney(profit),
          configuredPrice: configuredPrice.isPositive() ? inventoryUnitCost(configuredPrice) : null,
          // Wave 11: the exact value the issue relieved, what a reversal restores.
          valueMoved: inventoryMoney(relievedValue(issued)),
        })
        .returning({ id: salesItems.id });

      relieved = relieved.plus(relievedValue(issued));
      await postStockMovementTx(
        tx,
        {
          companyId: req.session.currentCompanyId!,
          stockItemId: stockItem.id,
          kind: "issue",
          quantity: inventoryQuantity(quantity.abs()),
          unitCost: inventoryUnitCost(costPrice.abs()),
          fromLocationId: locationId,
          occurredAt: new Date(`${saleDate}T00:00:00.000Z`).toISOString(),
          source: {
            sourceType: "pos-import",
            sourceId: String(voucher.id),
            idempotencyKey: `pos-import:${voucher.id}:${saleItem.id}`,
          },
          actor: {
            userId: req.session.userId,
            username: req.session.username,
            reason: `POS import ${voucherNumber}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }

    // Perpetual inventory (wave 8.1): the exact value the import took out of stock.
    await postSaleCogsTx(tx, {
      companyId: req.session.currentCompanyId!,
      saleVoucherId: voucher.id,
      saleVoucherNumber: voucherNumber,
      voucherDate: saleDate,
      locationId,
      relieved,
    });
    return voucher;
  });

  res.json({
    success: true,
    voucher: createdVoucher,
    itemsCount: items.length,
    totalSales: inventoryMoney(totalSales),
  });
  return { createdVoucher };
}
