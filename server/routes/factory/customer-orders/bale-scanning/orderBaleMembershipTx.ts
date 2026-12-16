/**
 * Which bales are already on a loading order, read inside the caller's
 * transaction. Bulk imports call these after locking the order row
 * (`SELECT ... FOR UPDATE`), the lock every bale writer for that order takes,
 * so the answer cannot change before the insert commits and a bale is never
 * added to the same order twice.
 */
import { and, eq } from "drizzle-orm";
import { customerOrderBales } from "@shared/schema";
import type { DbTransaction } from "../../../../db";

export async function isBaleOnOrderTx(tx: DbTransaction, orderId: number, baleId: number): Promise<boolean> {
  const rows = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(and(eq(customerOrderBales.orderId, orderId), eq(customerOrderBales.baleId, baleId)))
    .limit(1);
  return rows.length > 0;
}

export async function orderBaleIdsTx(tx: DbTransaction, orderId: number): Promise<Set<number>> {
  const rows = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, orderId));
  return new Set(rows.map((row) => row.baleId).filter((id): id is number => id != null));
}
