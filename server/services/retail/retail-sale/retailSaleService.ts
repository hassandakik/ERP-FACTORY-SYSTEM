import { and, eq, inArray, sql } from "drizzle-orm";
import {
  retailPosReturnItems,
  retailPosReturns,
  retailPosSaleItems,
  retailPosSales,
  retailStockMovements,
} from "@shared/schema";
import type Decimal from "decimal.js";
import {
  addMovement,
  lockInventoryRowExact,
  nextAverageCost,
  setInventoryQuantity,
  type RetailTransaction,
} from "../retailStockLedger";
import { trackRetailStockValueTx, type RetailStockValueTracker } from "../retailInventoryJournal";
import { lockSackPosCompanyTx } from "../retailSackPosStockTx";
import { returnSackPosStockTx, restoreLegacyReturnAlongsideSacksTx } from "../retailSackPosReturnTx";
import { nextRetailReturnQuantity, validateRetailReturnQuantity } from "../retailStockMath";
import { lineAmount, MoneyDecimal, toMoney } from "../../../lib/money";
import { toNumber } from "./retailSaleServiceLoadSaleResponse";
export { ensureRetailVariant, loadSaleResponse, resolveRetailItemImages } from "./retailSaleServiceLoadSaleResponse";
export type {
  RetailSaleApprovalSnapshot,
  RetailSaleInput,
  RetailSaleLineRequest,
  RetailSalePricingInput,
  RetailSaleVariantRow,
} from "./retailSaleServiceLoadSaleResponse";
export { createRetailSaleInTx, prepareRetailSalePricing } from "./createRetailSaleInTx";

export interface RetailReturnInput {
  companyId: number;
  saleId: number;
  locationId: number;
  idempotencyKey: string;
  notes?: string | null;
  items: Array<{ saleItemId: number; quantity: number; restock?: boolean }>;
  userId: string;
  metadata?: Record<string, unknown>;
}

function returnRequests(items: RetailReturnInput["items"], conflictMessage: string) {
  const expected = new Map<number, { quantity: number; restock: boolean }>();
  for (const line of items) {
    const restock = line.restock !== false;
    const previous = expected.get(line.saleItemId);
    if (previous && previous.restock !== restock) throw new Error(conflictMessage);
    expected.set(line.saleItemId, { quantity: (previous?.quantity ?? 0) + line.quantity, restock });
  }
  return expected;
}

async function priorReturnLines(tx: RetailTransaction, companyId: number, saleId: number, returnId: number) {
  return tx
    .select({
      saleItemId: retailPosReturnItems.saleItemId,
      quantity: retailPosReturnItems.quantity,
      restocked: retailPosReturnItems.restocked,
      unitCost: retailPosReturnItems.unitCost,
      bookedCost: sql<string | null>`${retailStockMovements.metadata}->'sackReturnAllocation'->>'bookedCost'`,
      trackedSale: sql<boolean>`EXISTS (
          SELECT 1 FROM retail_stock_movements sold WHERE sold.company_id=${companyId}
          AND sold.event_key='sale:' || ${saleId}::text || ':' || ${retailPosReturnItems.saleItemId}::text
          AND sold.reference_type='retail_pos_sale' AND sold.movement_type='sale' AND sold.metadata ? 'sackAllocation'
        )`,
    })
    .from(retailPosReturnItems)
    .leftJoin(
      retailStockMovements,
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.movementType, "return"),
        eq(retailStockMovements.referenceType, "retail_pos_return"),
        eq(retailStockMovements.referenceId, String(returnId)),
        eq(retailStockMovements.variantId, retailPosReturnItems.variantId),
        eq(retailStockMovements.locationId, retailPosReturnItems.locationId),
        sql`${retailStockMovements.eventKey}='return:' || ${returnId}::text || ':' || ${retailPosReturnItems.id}::text`
      )
    )
    .where(and(eq(retailPosReturnItems.companyId, companyId), eq(retailPosReturnItems.returnId, returnId)));
}

async function replayReturn(tx: RetailTransaction, input: RetailReturnInput) {
  const { companyId, saleId } = input;
  const [existing] = await tx
    .select({
      id: retailPosReturns.id,
      saleId: retailPosReturns.saleId,
      locationId: retailPosSales.locationId,
      refundAmount: retailPosReturns.refundAmount,
      refundTaxAmount: retailPosReturns.refundTaxAmount,
    })
    .from(retailPosReturns)
    .innerJoin(
      retailPosSales,
      and(eq(retailPosSales.id, retailPosReturns.saleId), eq(retailPosSales.companyId, companyId))
    )
    .where(and(eq(retailPosReturns.companyId, companyId), eq(retailPosReturns.idempotencyKey, input.idempotencyKey)))
    .limit(1);
  if (!existing) throw new Error("Return retry could not be resolved");
  if (existing.saleId !== saleId) {
    throw new Error("Return idempotency key was already used for another sale");
  }
  if (existing.locationId !== input.locationId) {
    throw new Error("Return location must match the original sale location");
  }
  const priorLines = await priorReturnLines(tx, companyId, saleId, existing.id);
  const expected = returnRequests(input.items, "Conflicting restock disposition on return retry");
  if (
    priorLines.length !== expected.size ||
    priorLines.some((line) => {
      const requested = expected.get(line.saleItemId);
      return (
        !requested ||
        Math.abs(toNumber(line.quantity) - requested.quantity) > 0.000001 ||
        line.restocked !== requested.restock
      );
    })
  ) {
    throw new Error("Return idempotency key was already used for different items or quantities");
  }
  const restoredCost = priorLines.reduce((total, line) => {
    if (!line.restocked) return total;
    if (!line.trackedSale && line.bookedCost === null) return total.plus(lineAmount(line.quantity, line.unitCost));
    if (!line.bookedCost || !/^\d+\.\d{2}$/.test(line.bookedCost)) {
      throw new Error("Original booked sack return cost is unavailable");
    }
    return total.plus(line.bookedCost);
  }, new MoneyDecimal(0));
  return {
    returnId: existing.id,
    replayed: true,
    refundAmount: toMoney(existing.refundAmount),
    refundTaxAmount: toMoney(existing.refundTaxAmount),
    refundValue: toMoney(existing.refundAmount),
    costValue: restoredCost,
  };
}

async function lockReturnItems(tx: RetailTransaction, companyId: number, saleId: number, saleItemIds: number[]) {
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
async function restoreStock(tx: RetailTransaction, saleItem: ReturnItem, line: ReturnStockInput) {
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

/**
 * Returns sold units to the original sale location, restoring the exact variant that
 * was sold and refunding the actual historical amount paid (`gross_unit_price`,
 * tax included) rather than the current or list price. Idempotent on (company, idempotencyKey).
 */
export async function createRetailReturnInTx(
  tx: RetailTransaction,
  input: RetailReturnInput
): Promise<{
  returnId: number;
  replayed: boolean;
  refundAmount: Decimal;
  refundTaxAmount: Decimal;
  refundValue: Decimal;
  costValue: Decimal;
  /** Wave 17 (D): journals the stock value returned, after the refund journal (null on a replay). */
  stockValue?: RetailStockValueTracker;
}> {
  const { companyId, saleId } = input;
  await lockSackPosCompanyTx(tx, companyId);
  const [createdReturn] = await tx
    .insert(retailPosReturns)
    .values({
      companyId,
      saleId,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date(),
      createdBy: input.userId,
      notes: input.notes ?? null,
    })
    .onConflictDoNothing({ target: [retailPosReturns.companyId, retailPosReturns.idempotencyKey] })
    .returning({ id: retailPosReturns.id });
  if (!createdReturn) return replayReturn(tx, input);
  await tx.execute(sql`select id from retail_pos_sales where id = ${saleId} and company_id = ${companyId} for update`);
  const [sale] = await tx
    .select({ id: retailPosSales.id, locationId: retailPosSales.locationId, status: retailPosSales.status })
    .from(retailPosSales)
    .where(and(eq(retailPosSales.id, saleId), eq(retailPosSales.companyId, companyId)))
    .limit(1);
  if (!sale) throw new Error("Retail sale not found");
  if (sale.locationId !== input.locationId) throw new Error("Return location must match the original sale location");
  if (sale.status !== "completed") throw new Error("Canceled sales cannot receive additional returns");

  const aggregate = returnRequests(
    input.items,
    "One sale line cannot have mixed restock dispositions in the same return"
  );
  // Lock and preload every referenced sale item in one statement. Locking in a
  // deterministic id order also keeps concurrent returns from deadlocking each other.
  const saleItemIds = [...aggregate.keys()].sort((a, b) => a - b);
  const saleItemRows = await lockReturnItems(tx, companyId, saleId, saleItemIds);
  const saleItemsById = new Map(saleItemRows.map((row) => [row.id, row]));
  for (const variantId of [...new Set(saleItemRows.map((row) => row.variantId))].sort((a, b) => a - b))
    await lockInventoryRowExact(tx, companyId, variantId, sale.locationId);
  const stockValue = await trackRetailStockValueTx(
    tx,
    companyId,
    saleItemRows.map((row) => ({ variantId: row.variantId, locationId: sale.locationId }))
  );

  let refundAmount = new MoneyDecimal(0);
  let refundTaxAmount = new MoneyDecimal(0);
  let costValue = new MoneyDecimal(0);
  for (const [saleItemId, { quantity, restock }] of aggregate) {
    const saleItem = saleItemsById.get(saleItemId);
    if (!saleItem) throw new Error(`Sale item ${saleItemId} not found`);
    const sold = toNumber(saleItem.quantity);
    const alreadyReturned = toNumber(saleItem.returnedQuantity);
    const nextReturnedQuantity = validateRetailReturnQuantity(sold, alreadyReturned, quantity);

    const { after, tracked, exactStock, stock } = await restoreStock(tx, saleItem, {
      saleId,
      companyId,
      locationId: sale.locationId,
      quantity,
      restock,
      stockValue,
    });
    await tx
      .update(retailPosSaleItems)
      .set({ returnedQuantity: String(nextReturnedQuantity) })
      .where(eq(retailPosSaleItems.id, saleItem.id));

    // Refund basis: the historic tax-inclusive price paid for this line.
    // Exact money (wave 17 C): Decimal, never a float product.
    const grossPerUnit = toMoney(saleItem.grossUnitPrice).gt(0)
      ? toMoney(saleItem.grossUnitPrice)
      : toMoney(saleItem.unitPrice);
    const lineRefund = lineAmount(quantity, grossPerUnit).toDecimalPlaces(6);
    const lineRefundTax =
      sold > 0 ? toMoney(saleItem.taxAmount).times(quantity).div(sold).toDecimalPlaces(6) : new MoneyDecimal(0);
    refundAmount = refundAmount.plus(lineRefund);
    refundTaxAmount = refundTaxAmount.plus(lineRefundTax);
    if (restock) costValue = costValue.plus(tracked?.costValue ?? lineAmount(quantity, saleItem.unitCost));

    const [returnItem] = await tx
      .insert(retailPosReturnItems)
      .values({
        companyId,
        returnId: createdReturn.id,
        saleItemId: saleItem.id,
        variantId: saleItem.variantId,
        locationId: sale.locationId,
        quantity: String(quantity),
        unitPrice: saleItem.unitPrice,
        unitCost: tracked?.unitCost ?? saleItem.unitCost,
        grossUnitPrice: grossPerUnit.toFixed(),
        taxAmount: lineRefundTax.toFixed(),
        restocked: restock,
      })
      .returning({ id: retailPosReturnItems.id });
    if (!returnItem) throw Error("Return item was not created");
    await addMovement(tx, {
      companyId,
      variantId: saleItem.variantId,
      locationId: sale.locationId,
      movementType: "return",
      // Keep a zero-delta audit movement even for an un-restocked return. This
      // preserves the chain without pretending damaged goods are sellable.
      quantityDelta: restock ? quantity : 0,
      before: tracked ? exactStock.quantity : stock.quantity,
      after,
      eventKey: `return:${createdReturn.id}:${returnItem.id}`,
      referenceType: "retail_pos_return",
      referenceId: createdReturn.id,
      createdBy: input.userId,
      metadata: {
        ...input.metadata,
        saleId,
        saleItemId: saleItem.id,
        returnItemId: returnItem.id,
        restocked: restock,
        returnedQuantity: quantity,
        ...(tracked ? { sackReturnAllocation: tracked.evidence } : {}),
      },
    });
  }
  refundAmount = refundAmount.toDecimalPlaces(6);
  refundTaxAmount = refundTaxAmount.toDecimalPlaces(6);
  await tx
    .update(retailPosReturns)
    .set({ refundAmount: refundAmount.toFixed(), refundTaxAmount: refundTaxAmount.toFixed() })
    .where(eq(retailPosReturns.id, createdReturn.id));
  return {
    returnId: createdReturn.id,
    replayed: false,
    refundAmount,
    refundTaxAmount,
    refundValue: refundAmount,
    costValue,
    stockValue,
  };
}
