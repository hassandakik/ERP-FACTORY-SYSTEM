/**
 * Refusing to delete a container that POS sales are still waiting for.
 *
 * Reversing an offload makes the later sales of its stock optional and keeps a
 * list of them, so the next offload can post them again. That list goes with
 * the container: deleting it would leave those sales optional with nothing
 * left to post them again. Every path that deletes a container asks here first.
 * A sale posted again by hand, or deleted, no longer waits and does not block.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { containerOffloadSuspendedSales, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";

export async function assertNoHeldOffloadSalesTx(tx: DbTransaction, containerId: number): Promise<void> {
  const [held] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(containerOffloadSuspendedSales)
    .innerJoin(vouchers, eq(vouchers.id, containerOffloadSuspendedSales.voucherId))
    .where(
      and(
        eq(containerOffloadSuspendedSales.containerId, containerId),
        isNull(containerOffloadSuspendedSales.restoredAt),
        eq(vouchers.optional, true),
        isNull(vouchers.deletedAt)
      )
    );
  const count = Number(held?.count ?? 0);
  if (count > 0) throw HttpError.coded(409, "CONTAINER_HAS_HELD_POS_SALES", { count });
}
