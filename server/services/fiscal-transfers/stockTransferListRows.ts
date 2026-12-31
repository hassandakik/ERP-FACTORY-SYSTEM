// Extracted from server/routes/fiscal-transfers/reads.ts (the stock transfer list reads and row shaping).
import { db } from "../../db";
import { stockItems, stockTransferVouchers, stockTransferItems, vouchers, locations } from "@shared/schema";
import { eq, and, desc, inArray, isNull, gte, lte } from "drizzle-orm";
import { moneyString, sumMoney } from "../../lib/money";
import { posTransferVisibleItems, type getPosTransferScopes } from "../pos/posDaybookTransferAccess";

type TransferVoucherRow = Awaited<ReturnType<typeof listStockTransferVouchers>>[number];
type TransferItemRow = Awaited<ReturnType<typeof selectTransferItems>>[number];
type PosTransferScope = NonNullable<ReturnType<Awaited<ReturnType<typeof getPosTransferScopes>>["get"]>>;

/** Lookups shared by every row of the list. */
export type TransferListContext = {
  isPosUserList: boolean;
  transferScopes: Map<number, PosTransferScope>;
  locationMap: Map<number, string>;
  itemsByTransfer: Map<number, TransferItemRow[]>;
  stockItemMap: Map<number, string>;
};

/** All stock transfer vouchers for this company via vouchers join, newest first. */
export async function listStockTransferVouchers(companyId: number, startDate: string | null, endDate: string | null) {
  const voucherConditions = [
    eq(vouchers.companyId, companyId),
    eq(vouchers.voucherType, "Stock Transfer"),
    isNull(vouchers.deletedAt),
  ];
  if (startDate) voucherConditions.push(gte(vouchers.voucherDate, startDate));
  if (endDate) voucherConditions.push(lte(vouchers.voucherDate, endDate));

  return db
    .select({
      transferId: stockTransferVouchers.id,
      chargeVoucherId: stockTransferVouchers.chargeVoucherId,
      landedAmount: vouchers.totalAmount,
      voucherId: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherDate: vouchers.voucherDate,
      notes: stockTransferVouchers.notes,
      inventoryApplied: stockTransferVouchers.inventoryApplied,
      sourceLocationId: stockTransferVouchers.sourceLocationId,
      destinationLocationId: stockTransferVouchers.destinationLocationId,
      createdAt: stockTransferVouchers.createdAt,
    })
    .from(stockTransferVouchers)
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(and(...voucherConditions))
    .orderBy(desc(vouchers.voucherDate), desc(vouchers.id))
    .execute();
}

/** Source and destination location ids named by the transfers. */
export function transferLocationIds(rows: TransferVoucherRow[]) {
  const locationIds = new Set<number>();
  for (const r of rows) {
    if (r.sourceLocationId) locationIds.add(r.sourceLocationId);
    if (r.destinationLocationId) locationIds.add(r.destinationLocationId);
  }
  return locationIds;
}

export async function loadLocationNames(companyId: number, locationIds: Set<number>) {
  const locationRows =
    locationIds.size > 0
      ? await db
          .select({ id: locations.id, name: locations.name })
          .from(locations)
          .where(and(eq(locations.companyId, companyId), inArray(locations.id, Array.from(locationIds))))
          .execute()
      : [];
  return new Map(locationRows.map((l) => [l.id, l.name]));
}

function selectTransferItems(transferIds: number[]) {
  return db
    .select({
      transferId: stockTransferItems.transferId,
      totalAmount: stockTransferItems.totalAmount,
      stockItemId: stockTransferItems.stockItemId,
      quantity: stockTransferItems.quantity,
      sourceLocationId: stockTransferItems.sourceLocationId,
    })
    .from(stockTransferItems)
    .where(inArray(stockTransferItems.transferId, transferIds))
    .execute();
}

/** Item rows grouped by transfer, and the names of their stock items. */
export async function loadTransferItems(companyId: number, transferIds: number[]) {
  // Batch-fetch item counts and totals per transfer
  const itemRows = await selectTransferItems(transferIds);

  // Batch-fetch stock item names
  const stockItemIds = [...new Set(itemRows.map((i) => i.stockItemId).filter(Boolean))] as number[];
  const stockItemRows =
    stockItemIds.length > 0
      ? await db
          .select({ id: stockItems.id, name: stockItems.name })
          .from(stockItems)
          .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, stockItemIds)))
          .execute()
      : [];
  const stockItemMap = new Map(stockItemRows.map((s) => [s.id, s.name]));

  // Group all items by transfer
  const itemsByTransfer = new Map<number, typeof itemRows>();
  for (const item of itemRows) {
    const arr = itemsByTransfer.get(item.transferId) || [];
    arr.push(item);
    itemsByTransfer.set(item.transferId, arr);
  }
  return { itemsByTransfer, stockItemMap };
}

function transferSourceLocationName(
  r: TransferVoucherRow,
  isDestUser: boolean,
  posLocationIdList: number | null,
  locationMap: Map<number, string>
) {
  return isDestUser
    ? r.sourceLocationId
      ? (locationMap.get(r.sourceLocationId) ?? "Multi-source")
      : "Multi-source"
    : posLocationIdList
      ? (locationMap.get(posLocationIdList) ?? "Unknown")
      : r.sourceLocationId
        ? (locationMap.get(r.sourceLocationId) ?? "Multi-source")
        : "Multi-source";
}

/** One list row; a POS user sees only the items and location of their side of the transfer. */
export function transferListRow(context: TransferListContext, r: TransferVoucherRow) {
  const { isPosUserList, transferScopes, locationMap, itemsByTransfer, stockItemMap } = context;
  const allItems = itemsByTransfer.get(r.transferId) || [];
  const posScope = transferScopes.get(r.voucherId);
  const posLocationIdList = posScope?.displayLocationId ?? null;
  const isDestUser = posScope?.isDestination ?? false;
  const myItems = isPosUserList ? (posScope ? posTransferVisibleItems(allItems, posScope) : []) : allItems;
  const totalAmount = sumMoney(myItems.map((i) => i.totalAmount));
  const stockItemNames = [...new Set(myItems.map((i) => stockItemMap.get(i.stockItemId) ?? "").filter(Boolean))];
  return {
    transferId: r.transferId,
    voucherId: r.voucherId,
    voucherNumber: r.voucherNumber,
    voucherDate: r.voucherDate,
    notes: r.notes,
    inventoryApplied: r.inventoryApplied,
    sourceLocationId: isDestUser ? r.sourceLocationId : (posLocationIdList ?? r.sourceLocationId),
    sourceLocationName: transferSourceLocationName(r, isDestUser, posLocationIdList, locationMap),
    destinationLocationId: r.destinationLocationId,
    destinationLocationName: locationMap.get(r.destinationLocationId) ?? "Unknown",
    itemCount: myItems.length,
    quantity: sumMoney(myItems.map((i) => i.quantity)).toNumber(),
    totalAmount: isPosUserList
      ? 0
      : r.chargeVoucherId === r.voucherId
        ? Number(r.landedAmount)
        : Number(moneyString(totalAmount)),
    stockItemNames,
    createdAt: r.createdAt,
  };
}
