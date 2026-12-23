import { type DatabaseOrTransaction } from "../../../db";
import {
  containerOffloadItems,
  containerOffloads,
  containers,
  creditNoteItems,
  inventory,
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";

/** The stock items a location ever held or moved, by location. */
export type LocationItemSeeds = Map<number, Set<number>>;

export function addSeed(seeds: LocationItemSeeds, locationId: number | null, stockItemId: number | null): void {
  if (locationId !== null && stockItemId !== null) seeds.get(locationId)?.add(stockItemId);
}

/**
 * Adds every item with a stored row at the locations to `seeds`, and returns
 * the stored inventory rows. `includeIdleItems` also adds items that only have
 * a document line there on any date: the replay leaves them at zero unless
 * they moved after its date, and then the movement itself adds them.
 */
export async function seedLocationStockItems(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  seeds: LocationItemSeeds,
  includeIdleItems: boolean
) {
  const currentInventory = await executor
    .select({
      locationId: inventory.locationId,
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .where(and(inArray(inventory.locationId, locationIds), eq(inventory.companyId, companyId)))
    .execute();

  for (const inv of currentInventory) addSeed(seeds, inv.locationId, inv.stockItemId);
  if (!includeIdleItems) return currentInventory;

  await seedDocumentItems(executor, companyId, locationIds, seeds);
  await seedTransferredItems(executor, companyId, locationIds, seeds);
  return currentInventory;
}

/** Items on the locations' sales, offloads, adjustments and credit/debit notes. */
async function seedDocumentItems(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  seeds: LocationItemSeeds
) {
  const salesStockItems = await executor
    .selectDistinct({ locationId: vouchers.locationId, stockItemId: salesItems.stockItemId })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(eq(vouchers.companyId, companyId), inArray(vouchers.locationId, locationIds), isNull(vouchers.deletedAt))
    )
    .execute();
  for (const item of salesStockItems) addSeed(seeds, item.locationId, item.stockItemId);

  const offloadStockItems = await executor
    .selectDistinct({ locationId: containerOffloads.locationId, stockItemId: containerOffloadItems.stockItemId })
    .from(containerOffloadItems)
    .innerJoin(containerOffloads, eq(containerOffloadItems.offloadId, containerOffloads.id))
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .where(and(eq(containers.companyId, companyId), inArray(containerOffloads.locationId, locationIds)))
    .execute();
  for (const item of offloadStockItems) addSeed(seeds, item.locationId, item.stockItemId);

  const adjustmentStockItems = await executor
    .selectDistinct({ locationId: stockAdjustmentVouchers.locationId, stockItemId: stockAdjustmentItems.stockItemId })
    .from(stockAdjustmentItems)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .innerJoin(vouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(stockAdjustmentVouchers.locationId, locationIds),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of adjustmentStockItems) addSeed(seeds, item.locationId, item.stockItemId);

  // Credit/Debit notes — the monthly-summary route's per-month buckets fold these
  // in (Credit Note = inward, Debit Note = outward), so the historical opening
  // reconstruction must seed and reverse them too or opening balances drift.
  const creditDebitNoteStockItems = await executor
    .selectDistinct({ locationId: creditNoteItems.locationId, stockItemId: creditNoteItems.stockItemId })
    .from(creditNoteItems)
    .innerJoin(vouchers, eq(creditNoteItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(creditNoteItems.locationId, locationIds),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of creditDebitNoteStockItems) addSeed(seeds, item.locationId, item.stockItemId);
}

/** Items transferred into or out of the locations. */
async function seedTransferredItems(
  executor: DatabaseOrTransaction,
  companyId: number,
  locationIds: number[],
  seeds: LocationItemSeeds
) {
  const transfersInStockItems = await executor
    .selectDistinct({
      locationId: stockTransferVouchers.destinationLocationId,
      stockItemId: stockTransferItems.stockItemId,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(stockTransferVouchers.destinationLocationId, locationIds),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of transfersInStockItems) addSeed(seeds, item.locationId, item.stockItemId);

  const transfersOutStockItems = await executor
    .selectDistinct({ locationId: stockTransferItems.sourceLocationId, stockItemId: stockTransferItems.stockItemId })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        inArray(stockTransferItems.sourceLocationId, locationIds),
        isNull(vouchers.deletedAt)
      )
    )
    .execute();
  for (const item of transfersOutStockItems) addSeed(seeds, item.locationId, item.stockItemId);
}
