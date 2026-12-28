/**
 * Named writes of factory_raw_stock beside changeFactoryRawStockUsedKgTx in
 * factoryStockState.ts, which every mix batch consumes and gives back through.
 *
 * Every write names the company the row belongs to, so an id from another
 * company changes nothing. The caller owns the transaction and any row lock.
 */
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { factoryRawStock } from "@shared/schema";
import type { DatabaseOrTransaction, DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

export type FactoryRawStock = typeof factoryRawStock.$inferSelect;
export type NewFactoryRawStock = typeof factoryRawStock.$inferInsert;

export interface FactoryRawStockKey {
  companyId: number;
  rawStockId: number;
}

/** What an opening-balance row records; its used kilograms and deletion have their own operations. */
export type OpeningRawStockDetails = Partial<
  Omit<NewFactoryRawStock, "id" | "companyId" | "containerId" | "usedKg" | "deletedAt">
>;

function rowOfCompany({ companyId, rawStockId }: FactoryRawStockKey): SQL | undefined {
  return and(eq(factoryRawStock.id, rawStockId), eq(factoryRawStock.companyId, companyId));
}

/** Adds the raw stock a container brought in and returns the row as stored. */
export async function addFactoryRawStockTx(tx: DbTransaction, row: NewFactoryRawStock): Promise<FactoryRawStock> {
  const [added] = await tx.insert(factoryRawStock).values(row).returning();
  return added;
}

/** Sets the kilograms received so far (a further receipt, a deduction or a correction). */
export async function setFactoryRawStockReceivedKg(
  executor: DatabaseOrTransaction,
  row: FactoryRawStockKey,
  receivedKg: string
): Promise<void> {
  await executor.update(factoryRawStock).set({ receivedKg }).where(rowOfCompany(row));
}

/** Sets the consumed kilograms to a recalculated figure. */
export async function setFactoryRawStockUsedKg(
  executor: DatabaseOrTransaction,
  rows: { companyId: number; rawStockIds: readonly number[] },
  usedKg: string
): Promise<void> {
  if (rows.rawStockIds.length === 0) return;
  await executor
    .update(factoryRawStock)
    .set({ usedKg })
    .where(and(eq(factoryRawStock.companyId, rows.companyId), inArray(factoryRawStock.id, [...rows.rawStockIds])));
}

/** Gives a container's raw stock `kg` back, never below zero used. */
export async function giveBackContainerRawStockTx(
  tx: DbTransaction,
  container: { companyId: number; containerId: number },
  kg: string
): Promise<void> {
  await tx
    .update(factoryRawStock)
    .set({ usedKg: sql`GREATEST(0, ${factoryRawStock.usedKg} - ${kg}::numeric)` })
    .where(
      and(eq(factoryRawStock.companyId, container.companyId), eq(factoryRawStock.containerId, container.containerId))
    );
}

/** Sets the cost per kg, in the container's currency and in USD. */
export async function setFactoryRawStockCostTx(
  tx: DbTransaction,
  row: FactoryRawStockKey,
  cost: { costPerKg: string; costPerKgUsd: string }
): Promise<void> {
  await tx.update(factoryRawStock).set(cost).where(rowOfCompany(row));
}

/** Edits what an opening-balance row records. */
export async function editOpeningRawStockTx(
  tx: DbTransaction,
  row: FactoryRawStockKey,
  details: OpeningRawStockDetails
): Promise<void> {
  if (Object.keys(details).length === 0) return;
  await tx.update(factoryRawStock).set(details).where(rowOfCompany(row));
}

/** Marks a row deleted. */
export async function removeFactoryRawStockTx(tx: DbTransaction, row: FactoryRawStockKey): Promise<void> {
  await tx.update(factoryRawStock).set({ deletedAt: new Date() }).where(rowOfCompany(row));
}

/** Brings a deleted row back; undefined when the company has no such row. */
export async function restoreFactoryRawStockTx(
  tx: DbTransaction,
  row: FactoryRawStockKey
): Promise<FactoryRawStock | undefined> {
  const [restored] = await tx.update(factoryRawStock).set({ deletedAt: null }).where(rowOfCompany(row)).returning();
  return restored;
}

/** Deletes one row for good. */
export function purgeFactoryRawStockTx(tx: DbTransaction, row: FactoryRawStockKey) {
  return tx.delete(factoryRawStock).where(rowOfCompany(row));
}

/** Deletes a container's rows for good; returns them with their database column names, as audit logs keep them. */
export async function purgeContainerRawStockTx(
  tx: DbTransaction,
  container: { companyId: number; containerId: number }
): Promise<Array<Record<string, unknown> & { id: number }>> {
  const purged = await tx.execute<Record<string, unknown> & { id: number }>(sql`
    DELETE FROM factory_raw_stock
     WHERE container_id = ${container.containerId} AND company_id = ${container.companyId}
    RETURNING *
  `);
  return resultRows(purged);
}
