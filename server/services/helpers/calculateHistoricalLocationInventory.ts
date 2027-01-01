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
  applyLocationMovement,
  exactMovementValue,
  plainNumber,
  type HistoricalLocationInventoryRow,
  type HistoricalStock,
} from "./inventoryHistoryHelpersExactMovementValue";
import { collectLocationInventoryMovements } from "./collectLocationInventoryMovements";

// ─── Historical inventory ─────────────────────────────────────────────────────
export async function calculateHistoricalLocationInventory(
  locationId: number,
  companyId: number,
  asOfDate: string,
  executor: DatabaseOrTransaction = db
): Promise<HistoricalLocationInventoryRow[]> {
  const byLocation = await replayInventory([locationId], companyId, asOfDate, executor, true);
  return byLocation.get(locationId) ?? [];
}

/**
 * The same quantities and values for several locations at once, for readers
 * that add them up: every document is read once for all locations instead of
 * once per location. Every requested location has an entry, empty when it has
 * no stock. Items that hold no stock row and did not move after the
 * date (all zero) are left out. Quantities and values are exact sums, so they
 * do not depend on the order lines are read in; the averageRate remembered by a
 * row without positive stock does, so do not report that one from here.
 */
export async function calculateHistoricalInventoryByLocation(
  requestedLocationIds: readonly number[],
  companyId: number,
  asOfDate: string,
  executor: DatabaseOrTransaction = db
): Promise<Map<number, HistoricalLocationInventoryRow[]>> {
  const locationIds = [...new Set(requestedLocationIds)];
  if (locationIds.length === 0) return new Map();
  return replayInventory(locationIds, companyId, asOfDate, executor, false);
}

/** A line leaves from its own location, or from its transfer's when it names none. */
const transferSourceLocation = sql<number>`COALESCE(${stockTransferItems.sourceLocationId}, ${stockTransferVouchers.sourceLocationId})`;
/** The column is maintained in the database but not declared on the Drizzle table. */
const containerNotDeleted = sql`${containers}.deleted_at IS NULL`;

async function replayInventory(
  locationIds: number[],
  companyId: number,
  asOfDate: string,
  executor: DatabaseOrTransaction,
  includeIdleItems: boolean
): Promise<Map<number, HistoricalLocationInventoryRow[]>> {
  const { cutoffDateStr, currentInventory, evidenceAfterDate, stock, adjustmentsAfterDate } =
    await collectLocationInventoryMovements(asOfDate, executor, locationIds, companyId, includeIdleItems);
  // TEMP DEBUG (historical opening-stock audit): show the reversal effect for
  // one sample stock item so a "stock added today, exported for a past range"
  // scenario can be verified end-to-end (current vs. after-cutoff adjustments
  // reversed vs. resulting historical qty).
  const matchesAdjustmentsAfterDate = () => DEBUG_HISTORICAL_INVENTORY && adjustmentsAfterDate.length > 0;
  if (matchesAdjustmentsAfterDate()) {
    const sample = adjustmentsAfterDate[0];
    const currentSample = currentInventory.find(
      (i) => i.stockItemId === sample.stockItemId && i.locationId === sample.locationId
    );
    const currentQty = toMoney(currentSample?.quantity).toString();
    const adjustmentsForSample = adjustmentsAfterDate.filter(
      (a) => a.stockItemId === sample.stockItemId && a.locationId === sample.locationId
    );
    const reversedQty = adjustmentsForSample.reduce((s, a) => s.plus(toMoney(a.quantity)), new MoneyDecimal(0));
    const historicalQty = (
      stock.get(sample.locationId)?.get(sample.stockItemId)?.quantity ?? new MoneyDecimal(0)
    ).toString();
    logger.info(
      `[calculateHistoricalLocationInventory] DEBUG sample stockItemId=${sample.stockItemId} locationId=${sample.locationId} cutoff=${cutoffDateStr} ` +
        `currentQty=${currentQty} afterCutoffAdjustmentsQty(signed,reversed)=${reversedQty} historicalOpeningQty=${historicalQty}`
    );
  }

  const transfersInAfterDate = await executor
    .select({
      locationId: stockTransferVouchers.destinationLocationId,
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
        inArray(stockTransferVouchers.destinationLocationId, locationIds),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const transfer of transfersInAfterDate) {
    const qty = toMoney(transfer.quantity);
    const value = exactMovementValue(transfer.totalAmount, qty, toMoney(transfer.rate), transfer.valueMoved);
    applyLocationMovement(stock, transfer.locationId, transfer.stockItemId, qty.negated(), value.negated());
  }

  const transfersOutAfterDate = await executor
    .select({
      locationId: transferSourceLocation,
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
        inArray(transferSourceLocation, locationIds),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) > ${cutoffDateStr}`
      )
    )
    .execute();

  for (const transfer of transfersOutAfterDate) {
    const qty = toMoney(transfer.quantity);
    const value = exactMovementValue(transfer.totalAmount, qty, toMoney(transfer.rate), transfer.valueMoved);
    applyLocationMovement(stock, transfer.locationId, transfer.stockItemId, qty, value);
  }

  const offloadsAfterDate = await executor
    .select({
      locationId: containerOffloads.locationId,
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
        containerNotDeleted,
        inArray(containerOffloads.locationId, locationIds),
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
    const resolveValue = () => (qty.isNegative() ? amount.negated() : amount);
    const value = resolveValue();
    applyLocationMovement(stock, offload.locationId, offload.stockItemId, qty.negated(), value.negated());
  }
  // Reverse credit/debit notes AFTER the target date. Credit Notes restored
  // stock (were inward) so reverse by subtracting; Debit Notes reduced stock
  // (were outward) so reverse by adding back — mirrors the sign convention
  // used in the monthly-summary month buckets.
  const creditDebitNotesAfterDate = await executor
    .select({
      locationId: creditNoteItems.locationId,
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
        inArray(creditNoteItems.locationId, locationIds),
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
      applyLocationMovement(stock, note.locationId, note.stockItemId, qty.negated(), value.negated());
    } else {
      applyLocationMovement(stock, note.locationId, note.stockItemId, qty, value);
    }
  }

  // Reverse the evidenced movements after the date: each line is the signed
  // change it made to the row.
  for (const movement of evidenceAfterDate) {
    if (movement.stockItemId === null) continue;
    applyLocationMovement(
      stock,
      movement.locationId,
      movement.stockItemId,
      toMoney(movement.quantityDelta ?? 0).negated(),
      toMoney(movement.valueDelta).negated()
    );
  }

  const stockItemIdList = [...new Set(Array.from(stock.values()).flatMap((items) => Array.from(items.keys())))];
  if (stockItemIdList.length === 0) return new Map(locationIds.map((id) => [id, []]));

  const itemDetails = await loadHistoricalItems(executor, companyId, stockItemIdList);
  const detailMap = new Map(itemDetails.map((d) => [d.id, d]));

  return new Map(Array.from(stock, ([locationId, items]) => [locationId, historicalRows(items, detailMap)]));
}

type HistoricalItem = Awaited<ReturnType<typeof loadHistoricalItems>>[number];

function historicalRows(
  items: Map<number, HistoricalStock>,
  detailMap: Map<number, HistoricalItem>
): HistoricalLocationInventoryRow[] {
  return Array.from(items, ([stockItemId, data]) => {
    const detail = detailMap.get(stockItemId);
    return {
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
    };
  });
}

function loadHistoricalItems(executor: DatabaseOrTransaction, companyId: number, itemIds: number[]) {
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
    .leftJoin(stockCategoriesTable, eq(stockItemsTable.categoryId, stockCategoriesTable.id))
    .where(and(eq(stockItemsTable.companyId, companyId), inArray(stockItemsTable.id, itemIds)));
}
