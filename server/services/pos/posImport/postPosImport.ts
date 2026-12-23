// Extracted from ./registerPosImportRoutes.ts
import { HttpError } from "../../../lib/httpHandlers";
import { exactCfaSaleAmounts } from "@shared/posCfaMoney";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { and, eq } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { storage } from "../../../storage";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { stockItems, inventory, salesItems, stockItemLocationPrices, type Voucher } from "@shared/schema";
import { MoneyDecimal } from "../../../lib/money";
import { postErpVoucherTx, type sessionPostingActor } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { postSaleCogsTx, relievedValue } from "../../accounting/perpetualInventory/saleCogs";
import { assertNoBaleMirrorMovementTx } from "../../accounting/perpetualInventory/cutoverRefusal";
import { canonicalStockMovementAdapter } from "../../../routes/import/posImportRoutesTypes";
import type { Request } from "express";
import type { PreparedPosImport } from "./preparePosImport";

/** Who imports: the session user, the request identity and the posting actor. */
export interface PosImportActor {
  userId: Request["session"]["userId"];
  username: Request["session"]["username"];
  /** erpRequestSourceId of the request: a retried request posts once. */
  requestSourceId: string;
  postingActor: ReturnType<typeof sessionPostingActor>;
}

/** Posts one POS Excel import (voucher, stock issues, sale items, cost of sales); returns the response body. */
export async function postPosImport(
  {
    companyId,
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
    PreparedPosImport,
    | "companyId"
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
  actor: PosImportActor,
  externalTx?: DbTransaction
) {
  const totalSales = importedSalesTotal(items);

  // Taking the transaction's return value rather than assigning an outer
  // `let` keeps the voucher's type: TypeScript cannot see that a callback ran.
  const post = async (tx: DbTransaction): Promise<Voucher> => {
    // Phase 22 (B): the sale posts through the central engine first (number
    // allocated there): its lines are the sale value, known from the items;
    // the stock issues and sale items below then reference the voucher.
    // A CFA sheet that carries its typed CFA prices posts their exact sum.
    const exactCfa = lockedPosCurrency.currency === "CFA" ? exactCfaSaleAmounts(items, nativeRate?.toFixed()) : null;
    const totalSalesAmount = exactCfa ? inventoryMoney(exactCfa.usdTotal) : inventoryMoney(totalSales);
    const nativeTransaction = (total: string) =>
      exactCfa && nativeRate
        ? { currency: "CFA", amount: exactCfa.nativeTotal, rate: nativeRate.toFixed() }
        : usdTimesRate(total);
    let relieved = new MoneyDecimal(0);
    const { voucher, replayed } = await postErpVoucherTx(tx, {
      companyId: companyId,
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
      source: { type: "pos-import", id: `${companyId}:${actor.requestSourceId}` },
      actor: actor.postingActor,
      metadata: { locationName: location.name },
    });
    if (externalTx && replayed) throw new HttpError(409, "Duplicate POS import");
    const voucherNumber = voucher.voucherNumber;

    for (const item of items) {
      relieved = relieved.plus(
        await issuePosImportItemTx(tx, { companyId, locationId, saleDate, voucher, actor }, item, Boolean(externalTx))
      );
    }

    // Perpetual inventory (wave 8.1): the exact value the import took out of stock.
    await postSaleCogsTx(tx, {
      companyId: companyId,
      saleVoucherId: voucher.id,
      saleVoucherNumber: voucherNumber,
      voucherDate: saleDate,
      locationId,
      relieved,
    });
    return voucher;
  };
  const createdVoucher = externalTx ? await post(externalTx) : await db.transaction(post);

  return {
    createdVoucher,
    body: {
      success: true,
      voucher: createdVoucher,
      itemsCount: items.length,
      totalSales: inventoryMoney(totalSales),
    },
  };
}

interface PosImportIssueContext {
  companyId: number;
  locationId: number;
  saleDate: string;
  voucher: Pick<Voucher, "id" | "voucherNumber">;
  actor: PosImportActor;
}

/** One imported line: its stock issue, sale item and stock movement. Returns the value it took out of stock. */
async function issuePosImportItemTx(
  tx: DbTransaction,
  { companyId, locationId, saleDate, voucher, actor }: PosImportIssueContext,
  item: PreparedPosImport["items"][number],
  exactCode = false
) {
  const voucherNumber = voucher.voucherNumber;
  const stockItem = await resolveImportProduct(tx, companyId, item, exactCode);
  // Wave 11: a factory bale-mirror item is sold in the factory after the cut-over.
  await assertNoBaleMirrorMovementTx(tx, companyId, [stockItem.id], "pos-import");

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

  const issued = await adjustInventory(tx, locationId, stockItem.id, quantity.negated().toNumber(), companyId);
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

  await postStockMovementTx(
    tx,
    {
      companyId: companyId,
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
        userId: actor.userId,
        username: actor.username,
        reason: `POS import ${voucherNumber}`,
      },
      allowNegativeStock: true,
    },
    canonicalStockMovementAdapter
  );
  return relievedValue(issued);
}

function importedSalesTotal(items: PreparedPosImport["items"]) {
  let totalSales = toInventoryDecimal(0);
  for (const item of items) {
    totalSales = addInventoryValues(
      totalSales,
      multiplyInventoryValues(toInventoryDecimal(item.quantity), toInventoryDecimal(item.rate))
    );
  }
  return totalSales;
}
async function resolveImportProduct(
  tx: DbTransaction,
  companyId: number,
  item: PreparedPosImport["items"][number],
  exactCode: boolean
) {
  const stockItem = exactCode
    ? (
        await tx
          .select()
          .from(stockItems)
          .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, item.barcode)))
          .limit(1)
      )[0]
    : await storage.getStockItemByCodeOrAlias(item.barcode, companyId);
  if (!stockItem) {
    throw new HttpError(400, `Stock item not found for barcode: ${item.barcode}`);
  }
  return stockItem;
}
