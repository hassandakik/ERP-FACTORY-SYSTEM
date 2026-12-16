/**
 * Which bales are already on a loading order, read inside the caller's
 * transaction. Bulk imports call these after locking the order row
 * (`SELECT ... FOR UPDATE`), the lock every bale writer for that order takes,
 * so the answer cannot change before the insert commits and a bale is never
 * added to the same order twice, even by a concurrent scan or import whose
 * snapshot of the order was read before this transaction.
 */
import { and, eq, inArray } from "drizzle-orm";
import { customerOrderBales } from "@shared/schema";
import type { BaleScanTx } from "./orderBaleScanTypes";

export async function isBaleOnOrderTx(tx: BaleScanTx, orderId: number, baleId: number): Promise<boolean> {
  const rows = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(and(eq(customerOrderBales.orderId, orderId), eq(customerOrderBales.baleId, baleId)))
    .limit(1);
  return rows.length > 0;
}

/** The given bales minus those already on the order. */
export async function balesNotOnOrderTx<T extends { id: number }>(
  tx: BaleScanTx,
  orderId: number,
  bales: T[]
): Promise<T[]> {
  if (bales.length === 0) return bales;
  const rows = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(
      and(
        eq(customerOrderBales.orderId, orderId),
        inArray(
          customerOrderBales.baleId,
          bales.map((bale) => bale.id)
        )
      )
    );
  const onOrder = new Set(rows.map((row) => row.baleId));
  return bales.filter((bale) => !onOrder.has(bale.id));
}
