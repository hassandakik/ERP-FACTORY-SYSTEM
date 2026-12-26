import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { factoryBaleProducts, factoryBales, inventory, locations, stockItems } from "@shared/schema";
import {
  factoryTransferRef,
  type FactoryTransferInput,
  type FactoryTransferRow,
} from "@shared/factoryRefStockTransfer";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { committedFactoryBaleIds } from "./shared/factoryBaleCommitments";
import {
  baleItemCodes,
  baleItemCoder,
  markInventoryShortfalls,
  stockItemDemand,
  transferCandidate,
  transferLocations,
  type TransferCandidate,
} from "./factoryRefTransferValidationRows";
import { groupBy } from "../../lib/groupBy";

export type { TransferCandidate };
export interface TransferValidation {
  source: { id: number; name: string };
  destination: { id: number; name: string };
  rows: TransferCandidate[];
}

export function publicTransferRow({
  reference,
  baleId,
  articleCode,
  productName,
  weightKg,
  error,
}: TransferCandidate): FactoryTransferRow {
  return { reference, baleId, articleCode, productName, weightKg, error };
}

/** The live catalogue products of the bales (none when no bale names one). */
async function loadBaleProductsTx(tx: DbTransaction, companyId: number, productIds: number[]) {
  return productIds.length
    ? await tx
        .select({
          id: factoryBaleProducts.id,
          articleCode: factoryBaleProducts.articleCode,
          code: factoryBaleProducts.code,
        })
        .from(factoryBaleProducts)
        .where(
          and(
            eq(factoryBaleProducts.companyId, companyId),
            inArray(factoryBaleProducts.id, productIds),
            isNull(factoryBaleProducts.deletedAt)
          )
        )
    : [];
}

/** Re-run this inside the posting transaction, after taking the factory loading
 * queue lock. Never accept a product, cost, quantity or bale ID from Excel. */
export async function validateFactoryRefTransfer(
  tx: DbTransaction,
  companyId: number,
  input: FactoryTransferInput,
  lock: boolean
): Promise<TransferValidation> {
  const { sourceLocationId, destinationLocationId } = input;
  if (sourceLocationId === destinationLocationId) {
    throw new HttpError(400, "Select two different locations.");
  }
  const locationQuery = tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.active, true),
        isNull(locations.deletedAt),
        inArray(locations.id, [sourceLocationId, destinationLocationId])
      )
    )
    .orderBy(asc(locations.id));
  const owned = lock ? await locationQuery.for("share") : await locationQuery;
  const { source, destination } = transferLocations(owned, sourceLocationId, destinationLocationId);

  const refs = [...new Set(input.references.map(factoryTransferRef))];
  const baleQuery = tx
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      articleCode: factoryBales.articleCode,
      productName: factoryBales.productName,
      productId: factoryBales.productId,
      baleCode: factoryBales.baleCode,
      status: factoryBales.status,
      deletedAt: factoryBales.deletedAt,
      locationId: factoryBales.erpLocationId,
      weightKg: factoryBales.weightKg,
      quantity: factoryBales.quantity,
      updatedAt: factoryBales.updatedAt,
    })
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        inArray(sql<string>`upper(trim(${factoryBales.referenceNumber}))`, refs)
      )
    )
    .orderBy(asc(factoryBales.id));
  const bales = lock ? await baleQuery.for("update") : await baleQuery;
  const ids = bales.map((bale) => bale.id);
  const productIds = [...new Set(bales.flatMap((bale) => (bale.productId === null ? [] : [bale.productId])))];
  const products = await loadBaleProductsTx(tx, companyId, productIds);
  const itemCode = baleItemCoder(products);
  const codes = baleItemCodes(bales, itemCode);
  const items = codes.length
    ? await tx
        .select({ id: stockItems.id, code: stockItems.code })
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true), inArray(stockItems.code, codes)))
    : [];
  const byCode = new Map(
    [...groupBy(items, (item) => item.code)].map(([code, group]) => [code, group.map((item) => item.id)])
  );

  const reserved = await committedFactoryBaleIds(tx, companyId, ids);

  const byRef = groupBy(bales, (bale) => factoryTransferRef(bale.referenceNumber));
  const context = { seen: new Set<string>(), byRef, reserved, byCode, itemCode, sourceLocationId };
  const rows: TransferCandidate[] = input.references.map((raw) => transferCandidate(raw, context));

  // Check aggregate SKU demand rather than each row in isolation.
  const counts = stockItemDemand(rows);
  const inventoryQuery = counts.size
    ? tx
        .select({
          stockItemId: inventory.stockItemId,
          locationId: inventory.locationId,
          quantity: inventory.quantity,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            inArray(inventory.locationId, [sourceLocationId, destinationLocationId]),
            inArray(inventory.stockItemId, [...counts.keys()])
          )
        )
        .orderBy(asc(inventory.stockItemId), asc(inventory.locationId))
    : null;
  const balances = inventoryQuery ? (lock ? await inventoryQuery.for("update") : await inventoryQuery) : [];
  markInventoryShortfalls(rows, balances, counts, { sourceLocationId, destinationLocationId });
  return { source, destination, rows };
}
