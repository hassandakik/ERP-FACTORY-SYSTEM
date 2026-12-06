import { and, desc, eq, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { exactSackRangeValue, readSubmittedSack } from "./retailSackBatchModel";
import { pendingSackStoredMetadata } from "./retailPendingSackService";

export type SackListFilter = {
  status?: "pending" | "submitted" | "reversed";
  reference?: string;
  supplierId?: number;
  limit?: number;
  offset?: number;
};

/** Company-scoped list. The route boundary must enforce cost and location access. */
export async function listRetailSacks(companyId: number, filter: SackListFilter = {}) {
  const limit = Math.min(100, Math.max(1, Math.trunc(filter.limit ?? 30)));
  const offset = Math.max(0, Math.trunc(filter.offset ?? 0));
  const conditions = [
    eq(retailStockOperations.companyId, companyId),
    eq(retailStockOperations.operationType, "pending_sack"),
  ];
  if (filter.status) conditions.push(sql`${retailStockOperations.metadata}->>'status' = ${filter.status}`);
  if (filter.supplierId)
    conditions.push(sql`${retailStockOperations.metadata}->>'supplierId' = ${String(filter.supplierId)}`);
  if (filter.reference?.trim())
    conditions.push(sql`(
    lower(${retailStockOperations.metadata}->>'sackReference') = ${filter.reference.trim().toLowerCase()}
    OR lower(${retailStockOperations.metadata}->>'sackCode') = ${filter.reference.trim().toLowerCase()})`);
  const records = await db
    .select({
      id: retailStockOperations.id,
      createdAt: retailStockOperations.createdAt,
      // Do not return potentially large line arrays in the list.
      metadata: sql<Record<string, unknown>>`${retailStockOperations.metadata} - 'contents' - 'batches' - 'allocation'`,
    })
    .from(retailStockOperations)
    .where(and(...conditions))
    .orderBy(desc(retailStockOperations.id))
    .limit(limit + 1)
    .offset(offset);
  return {
    rows: records
      .slice(0, limit)
      .map((record) => ({ ...record.metadata, operationId: record.id, createdAt: record.createdAt })),
    nextOffset: records.length > limit ? offset + limit : null,
  };
}

export async function getRetailSack(companyId: number, sackId: number) {
  const [record] = await db
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "pending_sack"),
        eq(retailStockOperations.id, sackId)
      )
    )
    .limit(1);
  if (!record) return null;
  if (record.metadata.status === "reversed") {
    return { ...record.metadata, operationId: record.id, stock: [], summary: null };
  }
  if (record.metadata.status === "pending") {
    const pending = pendingSackStoredMetadata.parse(record.metadata);
    return { ...record.metadata, operationId: record.id, pending, stock: [], summary: null };
  }
  const sack = readSubmittedSack(sackId, record.metadata);
  const summary = {
    receivedQuantity: sack.quantity,
    receivingQuantity: 0,
    availableQuantity: 0,
    soldQuantity: 0,
    discardedQuantity: 0,
    inTransitQuantity: 0,
    inTransitValue: new MoneyDecimal(0),
    stockValue: new MoneyDecimal(0),
    soldValue: new MoneyDecimal(0),
    discardedValue: new MoneyDecimal(0),
  };
  const stock = sack.batches.map((range) => {
    const value = exactSackRangeValue(sack, range);
    if (range.status === "receiving") summary.receivingQuantity += range.quantity;
    if (range.status === "available") summary.availableQuantity += range.quantity;
    if (range.status === "sold") {
      summary.soldQuantity += range.quantity;
      summary.soldValue = summary.soldValue.plus(value);
    } else if (range.status === "in_transit") {
      summary.inTransitQuantity += range.quantity;
      summary.inTransitValue = summary.inTransitValue.plus(value);
    } else if (range.status === "discarded") {
      summary.discardedQuantity += range.quantity;
      summary.discardedValue = summary.discardedValue.plus(value);
    } else summary.stockValue = summary.stockValue.plus(value);
    return { ...range, value: value.toFixed(6), unitCost: value.div(range.quantity).toFixed(6) };
  });
  return {
    ...record.metadata,
    operationId: record.id,
    stock,
    summary: {
      ...summary,
      stockValue: summary.stockValue.toFixed(6),
      soldValue: summary.soldValue.toFixed(6),
      inTransitValue: summary.inTransitValue.toFixed(6),
      discardedValue: summary.discardedValue.toFixed(6),
    },
  };
}
