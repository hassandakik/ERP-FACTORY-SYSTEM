// Extracted from ./transfers-update.ts to keep that module under the source-size cap.
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import {
  addInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  toInventoryDecimal,
} from "../../lib/inventoryMath";
import * as schema from "@shared/schema";
import { type StockAdjustmentItem } from "@shared/schema";
import { lineValueMoved } from "../../services/inventory/value-exact-reversal/valueExactReversal";
import { adjustInventory, receiveInventoryAtValue, reverseInventoryByExactValue } from "../../inventoryHelper";
import { lockInventoryRow } from "../inventoryRowLock";
import {
  canonicalStockMovementAdapter,
  isProductionAdjustment,
  sameDecimal,
  type UpdatedStockAdjustment,
} from "./updateStockTransfer";
import { lockStockAdjustmentVoucher } from "./lockStockAdjustmentVoucher";
import { replaceStockAdjustmentItems } from "./replaceStockAdjustmentItems";
import { postStockAdjustmentLedgerUpdate } from "./postStockAdjustmentLedgerUpdate";

export async function updateStockAdjustment(
  id: number,
  locationId: number,
  // Compared case-insensitively below and persisted verbatim: the column holds
  // whatever spelling the creating path wrote, and re-editing must not rewrite
  // it into a different case.
  adjustmentType: string,
  notes: string,
  items: Array<{ stockItemId: number; quantity: string; rate: string }>,
  voucherHeader?: { voucherDate?: string; description?: string },
  // Phase 21 (B): the caller's audit, written on this transaction so a failed
  // audit rolls the edit back.
  afterWriteTx?: (tx: DbTransaction, result: UpdatedStockAdjustment) => Promise<void>,
  existingTx?: DbTransaction
) {
  const work = async (tx: DbTransaction) => {
    // Follow the same lock order as stock-adjustment deletion: voucher first,
    // then the adjustment row. This serializes concurrent edit/delete requests
    // without creating a voucher<->adjustment deadlock.
    let [existingAdjustment] = await tx
      .select()
      .from(schema.stockAdjustmentVouchers)
      .where(eq(schema.stockAdjustmentVouchers.id, id));
    if (!existingAdjustment) throw new Error(`Stock adjustment ${id} not found`);

    const stockAdjustmentVoucher = await lockStockAdjustmentVoucher(tx, existingAdjustment);
    const { voucher } = stockAdjustmentVoucher;
    if (!voucher) throw new Error(`Voucher ${existingAdjustment.voucherId} not found`);

    const [lockedAdjustment] = await tx
      .select()
      .from(schema.stockAdjustmentVouchers)
      .where(eq(schema.stockAdjustmentVouchers.id, id))
      .for("update");
    if (!lockedAdjustment) throw new Error(`Stock adjustment ${id} not found`);
    existingAdjustment = lockedAdjustment;
    const replaceStockAdjustmentItemsResult = await replaceStockAdjustmentItems(
      { voucher },
      tx,
      id,
      existingAdjustment,
      locationId,
      adjustmentType,
      notes
    );
    const {
      isOptional,
      existingItems,
      location,
      usedHistoricalItemIds,
      ledgerBefore,
      reversalDeltas,
      updatedAdjustment,
      newLocation,
      productionAccountId,
    } = replaceStockAdjustmentItemsResult;

    let totalProductionValue = toInventoryDecimal(0);
    let totalConsumptionValue = toInventoryDecimal(0);
    let productionDelta = toInventoryDecimal(0);
    let consumptionDelta = toInventoryDecimal(0);

    const sortedUpdAdjItems = [...items].sort((a, b) => a.stockItemId - b.stockItemId);
    const adjustmentItems: StockAdjustmentItem[] = [];
    for (const item of sortedUpdAdjItems) {
      const quantity = toInventoryDecimal(item.quantity);
      const absoluteQuantity = quantity.abs();
      const requestedRate = toInventoryDecimal(item.rate);
      const isProduction = isProductionAdjustment(adjustmentType, quantity);

      let historicalMatch: (typeof existingItems)[number] | undefined;
      if (existingAdjustment.locationId === locationId) {
        historicalMatch = existingItems.find((oldItem) => {
          if (usedHistoricalItemIds.has(oldItem.id) || oldItem.stockItemId !== item.stockItemId) return false;
          const oldQuantity = toInventoryDecimal(oldItem.quantity);
          return isProductionAdjustment(existingAdjustment.adjustmentType, oldQuantity) === isProduction;
        });
      }
      if (historicalMatch) usedHistoricalItemIds.add(historicalMatch.id);

      let actualRate = requestedRate;
      let actualTotalAmount = multiplyInventoryValues(absoluteQuantity, requestedRate);
      let valueMoved: Decimal | null = null;

      if (!isOptional) {
        // Wave 17 B: reapplied through the value-exact path the create uses
        // (adjustInventory / reverseInventoryByExactValue), on the negative-stock
        // model: the line records the exact value it moved (value_moved), a
        // consumption may take the row short (a negative layer at the cost
        // memory, like the create), and nothing is clamped at zero. The hand
        // arithmetic here used to clamp the value at 0, leave value on a
        // zero-quantity row, and refuse a consumption with no stock row.
        const currentInventory = await lockInventoryRow(tx, locationId, item.stockItemId);
        if (isProduction) {
          // An unchanged production line reapplies its historical stored value
          // exactly; otherwise the requested rate defines the receipt value.
          const oldQty = historicalMatch ? toInventoryDecimal(historicalMatch.quantity).abs() : toInventoryDecimal(0);
          const oldRate = historicalMatch ? toInventoryDecimal(historicalMatch.rate) : toInventoryDecimal(0);
          if (historicalMatch && sameDecimal(oldQty, absoluteQuantity) && sameDecimal(oldRate, requestedRate)) {
            actualTotalAmount = toInventoryDecimal(historicalMatch.totalAmount).abs();
            actualRate = absoluteQuantity.gt(0) ? actualTotalAmount.dividedBy(absoluteQuantity) : requestedRate;
          }
          const moved = await receiveInventoryAtValue(tx, {
            locationId,
            stockItemId: item.stockItemId,
            quantity: absoluteQuantity,
            value: inventoryMoney(actualTotalAmount),
            companyId: newLocation.companyId,
            sourceVoucherType: "Stock Adjustment",
            sourceVoucherId: existingAdjustment.voucherId,
          });
          valueMoved = toInventoryDecimal(moved.valueDelta).abs();
          totalProductionValue = addInventoryValues(totalProductionValue, actualTotalAmount);
        } else {
          // The overlap with the old issue goes out at its historical value
          // exactly; only additional quantity is costed from the live row, as
          // the create costs it (its cost memory, else the item's opening rate
          // as the provisional cost of a shortage).
          const oldQty = historicalMatch ? toInventoryDecimal(historicalMatch.quantity).abs() : toInventoryDecimal(0);
          const oldValue = historicalMatch
            ? lineValueMoved({ valueMoved: historicalMatch.valueMoved, total: historicalMatch.totalAmount })
            : toInventoryDecimal(0);
          const overlapQty = historicalMatch ? Decimal.min(oldQty, absoluteQuantity) : toInventoryDecimal(0);
          const preservedValue = toInventoryDecimal(
            inventoryMoney(
              historicalMatch && oldQty.gt(0) ? oldValue.times(overlapQty).dividedBy(oldQty) : toInventoryDecimal(0)
            )
          );
          const extraQty = absoluteQuantity.minus(overlapQty);
          let moved = toInventoryDecimal(0);
          if (overlapQty.gt(0) && currentInventory) {
            const preserved = await reverseInventoryByExactValue(
              tx,
              locationId,
              item.stockItemId,
              overlapQty.toNumber(),
              preservedValue,
              newLocation.companyId,
              "Stock Adjustment",
              existingAdjustment.voucherId
            );
            moved = moved.plus(toInventoryDecimal(preserved?.valueDelta ?? 0));
          }
          const issueQty = overlapQty.gt(0) && currentInventory ? extraQty : absoluteQuantity;
          let extraValue = toInventoryDecimal(0);
          if (issueQty.gt(0)) {
            const row = currentInventory ? await lockInventoryRow(tx, locationId, item.stockItemId) : null;
            let incomingRate: number | undefined;
            let extraRate: Decimal;
            if (row) {
              extraRate = Decimal.max(toInventoryDecimal(row.average_rate), 0);
            } else {
              const [stockItem] = await tx
                .select()
                .from(schema.stockItems)
                .where(eq(schema.stockItems.id, item.stockItemId));
              if (!stockItem) throw new Error(`Stock item ${item.stockItemId} not found.`);
              extraRate = toInventoryDecimal(stockItem.openingRate);
              if (!extraRate.isPositive()) throw new Error(`Stock item "${stockItem.name}" has no opening rate set.`);
              incomingRate = extraRate.toNumber();
            }
            const issued = await adjustInventory(
              tx,
              locationId,
              item.stockItemId,
              issueQty.negated().toNumber(),
              newLocation.companyId,
              incomingRate,
              "Stock Adjustment",
              existingAdjustment.voucherId
            );
            moved = moved.plus(toInventoryDecimal(issued.valueDelta));
            extraValue = multiplyInventoryValues(issueQty, extraRate);
          }
          actualTotalAmount = addInventoryValues(
            overlapQty.gt(0) && currentInventory ? preservedValue : toInventoryDecimal(0),
            extraValue
          );
          actualRate = absoluteQuantity.gt(0) ? actualTotalAmount.dividedBy(absoluteQuantity) : requestedRate;
          valueMoved = moved.abs();
          totalConsumptionValue = addInventoryValues(totalConsumptionValue, actualTotalAmount);
        }
      }

      const [adjustmentItem] = await tx
        .insert(schema.stockAdjustmentItems)
        .values({
          adjustmentId: updatedAdjustment.id,
          stockItemId: item.stockItemId,
          quantity: inventoryQuantity(quantity),
          rate: inventoryUnitCost(actualRate),
          totalAmount: inventoryMoney(actualTotalAmount),
          valueMoved: valueMoved === null ? null : inventoryMoney(valueMoved),
        })
        .returning();
      adjustmentItems.push(adjustmentItem);
      if (valueMoved !== null) {
        if (isProduction) productionDelta = addInventoryValues(productionDelta, valueMoved);
        else consumptionDelta = addInventoryValues(consumptionDelta, valueMoved);
      }

      if (!isOptional && !absoluteQuantity.isZero()) {
        await postStockMovementTx(
          tx,
          {
            companyId: newLocation.companyId,
            stockItemId: item.stockItemId,
            kind: "adjustment",
            quantity: inventoryQuantity(absoluteQuantity),
            unitCost: inventoryUnitCost(actualRate),
            fromLocationId: isProduction ? undefined : locationId,
            toLocationId: isProduction ? locationId : undefined,
            occurredAt: new Date().toISOString(),
            source: {
              sourceType: "stock_adjustment_edit_apply",
              sourceId: String(existingAdjustment.voucherId),
              idempotencyKey: `stock-adjustment-edit:apply:${newLocation.companyId}:${id}:${adjustmentItem.id}`,
            },
            allowNegativeStock: true,
          },
          canonicalStockMovementAdapter
        );
      }
    }

    return await postStockAdjustmentLedgerUpdate(
      { isOptional, productionAccountId, location, reversalDeltas, ledgerBefore, updatedAdjustment, voucher },
      totalProductionValue,
      totalConsumptionValue,
      adjustmentType,
      tx,
      existingAdjustment,
      adjustmentItems,
      locationId,
      voucherHeader,
      productionDelta,
      consumptionDelta,
      afterWriteTx
    );
  };
  return existingTx ? work(existingTx) : db.transaction(work);
}
