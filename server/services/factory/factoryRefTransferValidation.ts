import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  customerOrderBales,
  customerOrders,
  factoryBaleProducts,
  factoryBales,
  factoryV3LoadBales,
  factoryV3Loads,
  inventory,
  locations,
  stockItems,
} from "@shared/schema";
import { factoryTransferRef, type FactoryTransferInput, type FactoryTransferRow } from "@shared/factoryRefStockTransfer";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";

export type TransferCandidate = FactoryTransferRow & {
  stockItemId?: number;
  updatedAt?: string;
};
export interface TransferValidation {
  source: { id: number; name: string };
  destination: { id: number; name: string };
  rows: TransferCandidate[];
}

export function publicTransferRow({ reference, baleId, articleCode, productName, weightKg, error }: TransferCandidate): FactoryTransferRow {
  return { reference, baleId, articleCode, productName, weightKg, error };
}

/** Re-run this inside the posting transaction, after taking the factory loading
 * queue lock. Never accept a product, cost, quantity or bale ID from Excel. */
export async function validateFactoryRefTransfer(
  tx: DbTransaction, companyId: number, input: FactoryTransferInput, lock: boolean,
): Promise<TransferValidation> {
  const { sourceLocationId, destinationLocationId } = input;
  if (sourceLocationId === destinationLocationId) {
    throw new HttpError(400, "Select two different locations.");
  }
  const locationQuery = tx.select({ id: locations.id, name: locations.name }).from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt),
      inArray(locations.id, [sourceLocationId, destinationLocationId]))).orderBy(asc(locations.id));
  const owned = lock ? await locationQuery.for("share") : await locationQuery;
  const source = owned.find((location) => location.id === sourceLocationId);
  const destination = owned.find((location) => location.id === destinationLocationId);
  if (!source || !destination) throw new HttpError(400, "Select active locations within this factory company.");

  const refs = [...new Set(input.references.map(factoryTransferRef))];
  const baleQuery = tx.select({
    id: factoryBales.id, referenceNumber: factoryBales.referenceNumber, articleCode: factoryBales.articleCode,
    productName: factoryBales.productName, productId: factoryBales.productId, baleCode: factoryBales.baleCode,
    status: factoryBales.status, deletedAt: factoryBales.deletedAt, locationId: factoryBales.erpLocationId,
    weightKg: factoryBales.weightKg, quantity: factoryBales.quantity, updatedAt: factoryBales.updatedAt,
  }).from(factoryBales).where(and(eq(factoryBales.companyId, companyId),
    inArray(sql<string>`upper(trim(${factoryBales.referenceNumber}))`, refs))).orderBy(asc(factoryBales.id));
  const bales = lock ? await baleQuery.for("update") : await baleQuery;
  const ids = bales.map((bale) => bale.id);
  const productIds = [...new Set(bales.flatMap((bale) => bale.productId === null ? [] : [bale.productId]))];
  const products = productIds.length ? await tx.select({
    id: factoryBaleProducts.id, articleCode: factoryBaleProducts.articleCode, code: factoryBaleProducts.code,
  }).from(factoryBaleProducts).where(and(eq(factoryBaleProducts.companyId, companyId),
    inArray(factoryBaleProducts.id, productIds), isNull(factoryBaleProducts.deletedAt))) : [];
  const productMap = new Map(products.map((product) => [product.id, product]));
  const itemCode = (bale: typeof bales[number]) => {
    const product = bale.productId === null ? null : productMap.get(bale.productId);
    return bale.productId === null ? bale.articleCode || bale.baleCode : product?.articleCode || product?.code;
  };
  const codes = [...new Set(bales.flatMap((bale) => {
    const code = itemCode(bale);
    return code ? [code] : [];
  }))];
  const items = codes.length ? await tx.select({ id: stockItems.id, code: stockItems.code })
    .from(stockItems).where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true),
      inArray(stockItems.code, codes))) : [];
  const byCode = new Map<string, number[]>();
  for (const item of items) byCode.set(item.code, [...(byCode.get(item.code) ?? []), item.id]);

  const orderLinks = ids.length ? await tx.select({ baleId: customerOrderBales.baleId }).from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderBales.orderId))
    .where(and(eq(customerOrders.companyId, companyId), isNull(customerOrders.deletedAt),
      ne(customerOrders.status, "CANCELLED"), inArray(customerOrderBales.baleId, ids))) : [];
  const legacyLinks = ids.length ? await tx.select({ baleId: factoryV3LoadBales.baleId }).from(factoryV3LoadBales)
    .innerJoin(factoryV3Loads, eq(factoryV3Loads.id, factoryV3LoadBales.loadId))
    .where(and(eq(factoryV3Loads.companyId, companyId), isNull(factoryV3LoadBales.removedAt),
      inArray(factoryV3Loads.status, ["expected_to_load", "loading"]), inArray(factoryV3LoadBales.baleId, ids))) : [];
  const reserved = new Set([...orderLinks, ...legacyLinks].map((link) => link.baleId));

  const byRef = new Map<string, typeof bales>();
  for (const bale of bales) {
    const key = factoryTransferRef(bale.referenceNumber);
    byRef.set(key, [...(byRef.get(key) ?? []), bale]);
  }
  const seen = new Set<string>();
  const rows: TransferCandidate[] = input.references.map((raw) => {
    const reference = factoryTransferRef(raw);
    if (seen.has(reference)) return { reference, error: "Duplicate REF code" };
    seen.add(reference);
    const matches = byRef.get(reference) ?? [];
    if (!matches.length) return { reference, error: "Factory bale REF not found (independent REF SACs are not supported)" };
    if (matches.length !== 1) return { reference, error: "Ambiguous REF code" };
    const bale = matches[0];
    const row: TransferCandidate = {
      reference: bale.referenceNumber, baleId: bale.id, articleCode: bale.articleCode,
      productName: bale.productName, weightKg: bale.weightKg, updatedAt: bale.updatedAt.toISOString(),
    };
    if (bale.deletedAt || bale.status !== "IN_STOCK") return { ...row, error: "Unavailable: " + bale.status };
    if (bale.locationId !== sourceLocationId) return { ...row, error: "Wrong source location" };
    if (reserved.has(bale.id)) return { ...row, error: "Bale is allocated to a customer loading" };
    if (bale.quantity !== 1) return { ...row, error: "Not an individually tracked one-unit bale" };
    const mapped = byCode.get(itemCode(bale) ?? "") ?? [];
    if (mapped.length !== 1) return { ...row, error: "Missing or ambiguous linked inventory item" };
    return { ...row, stockItemId: mapped[0] };
  });

  // Check aggregate SKU demand rather than each row in isolation.
  const counts = new Map<number, number>();
  for (const row of rows) if (!row.error && row.stockItemId) {
    counts.set(row.stockItemId, (counts.get(row.stockItemId) ?? 0) + 1);
  }
  const inventoryQuery = counts.size ? tx.select({
    stockItemId: inventory.stockItemId, locationId: inventory.locationId, quantity: inventory.quantity,
  }).from(inventory).where(and(eq(inventory.companyId, companyId),
    inArray(inventory.locationId, [sourceLocationId, destinationLocationId]),
    inArray(inventory.stockItemId, [...counts.keys()]))).orderBy(asc(inventory.stockItemId), asc(inventory.locationId)) : null;
  const balances = inventoryQuery ? (lock ? await inventoryQuery.for("update") : await inventoryQuery) : [];
  const balance = new Map(balances.map((item) => [item.stockItemId + ":" + item.locationId, toMoney(item.quantity)]));
  for (const row of rows) {
    if (row.error || !row.stockItemId) continue;
    const available = balance.get(row.stockItemId + ":" + sourceLocationId);
    const incoming = balance.get(row.stockItemId + ":" + destinationLocationId);
    if (!available || available.lt(counts.get(row.stockItemId)!)) {
      row.error = "Insufficient linked source inventory for this product";
    } else if (incoming?.isNegative()) {
      row.error = "Destination inventory has a shortage; reconcile before transferring";
    }
  }
  return { source, destination, rows };
}
