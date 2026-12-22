// Extracted from ./inventoryHistoryHelpers.ts to keep that module under the source-size cap.
import { type DatabaseOrTransaction, db } from "../../db";
import { logger } from "../../lib/logger";
import {
  containerOffloadItems,
  containerOffloads,
  containers,
  creditNoteItems,
  stockCategories as stockCategoriesTable,
  stockGroups as stockGroupsTable,
  stockItems as stockItemsTable,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { MoneyDecimal, toMoney } from "../../lib/money";
import {
  DEBUG_HISTORICAL_INVENTORY,
  applyHistoricalMovement,
  exactMovementValue,
  plainNumber,
  type HistoricalLocationInventoryRow,
} from "./inventoryHistoryHelpersExactMovementValue";
import { collectLocationInventoryMovements } from "./collectLocationInventoryMovements";

// ─── Historical inventory ─────────────────────────────────────────────────────
export async function calculateHistoricalLocationInventory(
  locationId: number,
  companyId: number,
  asOfDate: string,
  executor: DatabaseOrTransaction = db
): Promise<HistoricalLocationInventoryRow[]> {
  const locationInventoryMovementsResult = await collectLocationInventoryMovements(
    asOfDate,
    executor,
    locationId,
    companyId
  );
  if (locationInventoryMovementsResult.done) return locationInventoryMovementsResult.value;
  const { cutoffDateStr, currentInventory, evidenceAfterDate, inventoryMap, adjustmentsAfterDate } =
    locationInventoryMovementsResult;
  // TEMP DEBUG (historical opening-stock audit): show the reversal effect for
  // one sample stock item so a "stock added today, exported for a past range"
  // scenario can be verified end-to-end (current vs. after-cutoff adjustments
  // reversed vs. resulting historical qty).
  const matchesAdjustmentsAfterDate = () => DEBUG_HISTORICAL_INVENTORY && adjustmentsAfterDate.length > 0;
  if (matchesAdjustmentsAfterDate()) {
    const sample = adjustmentsAfterDate[0];
    const currentSample = currentInventory.find((i) => i.stockItemId === sample.stockItemId);
    const currentQty = toMoney(currentSample?.quantity).toString();
    const adjustmentsForSample = adjustmentsAfterDate.filter((a) => a.stockItemId === sample.stockItemId);
    const reversedQty = adjustmentsForSample.reduce((s, a) => s.plus(toMoney(a.quantity)), new MoneyDecimal(0));
    const historicalQty = (inventoryMap.get(sample.stockItemId)?.quantity ?? new MoneyDecimal(0)).toString();
    logger.info(
      `[calculateHistoricalLocationInventory] DEBUG sample stockItemId=${sample.stockItemId} locationId=${locationId} cutoff=${cutoffDateStr} ` +
        `currentQty=${currentQty} afterCutoffAdjustmentsQty(signed,reversed)=${reversedQty} historicalOpeningQty=${historicalQty}`
    );
  }

  const transfersInAfterDate = await executor
    .select({
      stockItemId: stockTransferItems.stockItemId,
      quantity: stockTransferItems.quantity,
      rate: stockTransferItems.rate,
      totalAmount: stockTransferItems.totalAmount,
      valueMoved: stockTransferItems.valueMoved,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(stockTransferVouchers.destinationLocationId, locationId),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const transfer of transfersInAfterDate) {
    const qty = toMoney(transfer.quantity);
    const value = exactMovementValue(transfer.totalAmount, qty, toMoney(transfer.rate), transfer.valueMoved);
    applyHistoricalMovement(inventoryMap, transfer.stockItemId, qty.negated(), value.negated());
  }

  const transfersOutAfterDate = await executor
    .select({
      stockItemId: stockTransferItems.stockItemId,
      quantity: stockTransferItems.quantity,
      rate: stockTransferItems.rate,
      totalAmount: stockTransferItems.totalAmount,
      valueMoved: stockTransferItems.valueMoved,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(stockTransferItems.sourceLocationId, locationId),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const transfer of transfersOutAfterDate) {
    const qty = toMoney(transfer.quantity);
    const value = exactMovementValue(transfer.totalAmount, qty, toMoney(transfer.rate), transfer.valueMoved);
    applyHistoricalMovement(inventoryMap, transfer.stockItemId, qty, value);
  }

  const offloadsAfterDate = await executor
    .select({
      stockItemId: containerOffloadItems.stockItemId,
      quantity: containerOffloadItems.quantity,
      rate: containerOffloadItems.rate,
      totalValue: containerOffloadItems.totalValue,
      valueMoved: containerOffloadItems.valueMoved,
    })
    .from(containerOffloadItems)
    .innerJoin(containerOffloads, eq(containerOffloadItems.offloadId, containerOffloads.id))
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .where(
      and(
        eq(containers.companyId, companyId),
        eq(containerOffloads.locationId, locationId),
        // A suspended (optional) offload's stock is already out of inventory.
        eq(containerOffloads.optional, false),
        // Dated as the stock-in journal dates it: the container's offload date,
        // else the offload's own timestamp (wave 15).
        sql`COALESCE(${containers.offloadDate}, (${containerOffloads.offloadedAt})::date) > ${cutoffDateStr}::date`
      )
    )
    .execute();

  for (const offload of offloadsAfterDate) {
    const qty = toMoney(offload.quantity);
    // An offload line's direction is the sign of its quantity: a net-negative
    // PO line returned stock (its value_moved is negative too), so it is
    // replayed as an issue, not as a receipt of a negative amount.
    const amount = exactMovementValue(offload.totalValue, qty, toMoney(offload.rate), offload.valueMoved);
    const resolveValue = () => qty.isNegative() ? amount.negated() : amount;
    const value = resolveValue();
    applyHistoricalMovement(inventoryMap, offload.stockItemId, qty.negated(), value.negated());
  }
  // Reverse credit/debit notes AFTER the target date. Credit Notes restored
  // stock (were inward) so reverse by subtracting; Debit Notes reduced stock
  // (were outward) so reverse by adding back — mirrors the sign convention
  // used in the monthly-summary month buckets.
  const creditDebitNotesAfterDate = await executor
    .select({
      stockItemId: creditNoteItems.stockItemId,
      quantity: creditNoteItems.quantity,
      inventoryCost: creditNoteItems.inventoryCost,
      valueMoved: creditNoteItems.valueMoved,
      noteType: vouchers.voucherType,
    })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(creditNoteItems.locationId, locationId),
        // An optional note is not in the ledger (wave 15).
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const note of creditDebitNotesAfterDate) {
    const qty = toMoney(note.quantity);
    const value = exactMovementValue(null, qty, toMoney(note.inventoryCost), note.valueMoved);
    if (note.noteType === "Credit Note") {
      applyHistoricalMovement(inventoryMap, note.stockItemId, qty.negated(), value.negated());
    } else {
      applyHistoricalMovement(inventoryMap, note.stockItemId, qty, value);
    }
  }

  // Reverse the evidenced movements after the date: each line is the signed
  // change it made to the row.
  for (const movement of evidenceAfterDate) {
    if (movement.stockItemId === null) continue;
    applyHistoricalMovement(
      inventoryMap,
      movement.stockItemId,
      toMoney(movement.quantityDelta ?? 0).negated(),
      toMoney(movement.valueDelta).negated()
    );
  }

  const stockItemIdList = Array.from(inventoryMap.keys());
  if (stockItemIdList.length === 0) return [];

  const itemDetails = await loadHistoricalItems(executor).where(inArray(stockItemsTable.id, stockItemIdList));

  const detailMap = new Map(itemDetails.map((d) => [d.id, d]));

  const results: HistoricalLocationInventoryRow[] = [];
  for (const [stockItemId, data] of Array.from(inventoryMap.entries())) {
    const accumulateDetail = () => {
      const detail = detailMap.get(stockItemId);
      results.push({
        stockItemId,
        quantity: plainNumber(data.quantity),
        averageRate: data.rate.toString(),
        totalValue: plainNumber(data.totalValue),
        stockItemCode: detail?.code ?? "",
        stockItemName: detail?.name ?? "",
        stockItemUom: detail?.uom ?? "",
        stockGroupId: detail?.stockGroupId ?? null,
        stockGroupName: detail?.stockGroupName ?? "",
        stockGroupCode: detail?.stockGroupCode ?? "",
        categoryId: detail?.categoryId ?? null,
        categoryName: detail?.categoryName ?? null,
        stockItemActive: detail?.active ?? true,
      });
    };
    accumulateDetail();
  }
  return results;
}

function loadHistoricalItems(executor: DatabaseOrTransaction) {
  return executor
    .select({
      id: stockItemsTable.id,
      code: stockItemsTable.code,
      name: stockItemsTable.name,
      uom: stockItemsTable.uom,
      stockGroupId: stockItemsTable.stockGroupId,
      stockGroupName: sql<string>`COALESCE(${stockGroupsTable.name}, '')`,
      stockGroupCode: sql<string>`COALESCE(${stockGroupsTable.code}, '')`,
      categoryId: stockItemsTable.categoryId,
      categoryName: stockCategoriesTable.name,
      active: stockItemsTable.active,
    })
    .from(stockItemsTable)
    .leftJoin(stockGroupsTable, eq(stockItemsTable.stockGroupId, stockGroupsTable.id))
    .leftJoin(stockCategoriesTable, eq(stockItemsTable.categoryId, stockCategoriesTable.id));
}
