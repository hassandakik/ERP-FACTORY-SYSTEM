import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  locations,
  vouchers,
  stockItems as items,
  salesItems,
  stockTransferItems,
  stockAdjustmentItems,
  stockTransferVouchers as transfers,
  stockAdjustmentVouchers as adjustments,
} from "@shared/schema";
import { requirePresent } from "../../lib/requirePresent";
import type { PageScope, PageRows } from "./isolatedErpQueries";

const source = alias(locations, "source");
const dest = alias(locations, "destination");

export async function loadSaleLinesPage({ tx, key, limit, offset, f, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: salesItems.id,
      voucherId: salesItems.voucherId,
      stockItemId: salesItems.stockItemId,
      code: items.code,
      quantity: salesItems.quantity,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .innerJoin(items, eq(items.id, salesItems.stockItemId))
    .where(
      and(
        posted,
        eq(vouchers.voucherType, "Sales"),
        active(items),
        key === "item_sales"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(salesItems.voucherId, requirePresent(f.voucherId)),
        filter(salesItems.id, items.code, items.name)
      )
    )
    .orderBy(salesItems.id)
    .limit(limit + 1)
    .offset(offset);
}
export async function loadTransferLinesPage({
  tx,
  key,
  limit,
  offset,
  f,
  active,
  filter,
  posted,
}: PageScope): PageRows {
  return tx
    .select({
      id: stockTransferItems.id,
      transferId: stockTransferItems.transferId,
      stockItemId: stockTransferItems.stockItemId,
      code: items.code,
      quantity: stockTransferItems.quantity,
      sourceLocationId: source.id,
      destinationLocationId: dest.id,
    })
    .from(stockTransferItems)
    .innerJoin(transfers, eq(transfers.id, stockTransferItems.transferId))
    .innerJoin(vouchers, eq(vouchers.id, transfers.voucherId))
    .innerJoin(
      source,
      eq(source.id, sql`coalesce(${stockTransferItems.sourceLocationId},${transfers.sourceLocationId})`)
    )
    .innerJoin(dest, eq(dest.id, transfers.destinationLocationId))
    .innerJoin(items, eq(items.id, stockTransferItems.stockItemId))
    .where(
      and(
        posted,
        active(source),
        active(dest),
        active(items),
        key === "item_transfers"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(stockTransferItems.transferId, requirePresent(f.transferId)),
        filter(stockTransferItems.id, items.code, items.name)
      )
    )
    .orderBy(stockTransferItems.id)
    .limit(limit + 1)
    .offset(offset);
}
export async function loadAdjustmentLinesPage({
  tx,
  key,
  limit,
  offset,
  f,
  active,
  filter,
  posted,
}: PageScope): PageRows {
  return tx
    .select({
      id: stockAdjustmentItems.id,
      adjustmentId: stockAdjustmentItems.adjustmentId,
      stockItemId: stockAdjustmentItems.stockItemId,
      code: items.code,
      quantity: stockAdjustmentItems.quantity,
      locationId: locations.id,
      type: adjustments.adjustmentType,
    })
    .from(stockAdjustmentItems)
    .innerJoin(adjustments, eq(adjustments.id, stockAdjustmentItems.adjustmentId))
    .innerJoin(vouchers, eq(vouchers.id, adjustments.voucherId))
    .innerJoin(locations, eq(locations.id, adjustments.locationId))
    .innerJoin(items, eq(items.id, stockAdjustmentItems.stockItemId))
    .where(
      and(
        posted,
        active(locations),
        active(items),
        key === "item_adjustments"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(stockAdjustmentItems.adjustmentId, requirePresent(f.adjustmentId)),
        filter(stockAdjustmentItems.id, items.code, items.name)
      )
    )
    .orderBy(stockAdjustmentItems.id)
    .limit(limit + 1)
    .offset(offset);
}
