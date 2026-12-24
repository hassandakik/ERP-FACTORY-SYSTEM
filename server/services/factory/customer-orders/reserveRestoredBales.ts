import { eq } from "drizzle-orm";
import { customerOrderBales, customerOrders, factoryBales } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { transitionFactoryBalesTx } from "../factoryStockState";
import { findBaleOnAnotherOrder } from "./baleOnAnotherOrder";

/** Take a restored loading's bales back, unless another order took one of them while this one was cancelled. */
export async function reserveRestoredBalesTx(tx: DbTransaction, orderId: number): Promise<void> {
  const [order] = await tx
    .select({ status: customerOrders.status, companyId: customerOrders.companyId })
    .from(customerOrders)
    .where(eq(customerOrders.id, orderId))
    .for("update");
  if (order?.status !== "CANCELLED") throw new HttpError(400, "Only CANCELLED orders can be restored");

  const bales = await tx
    .select({ id: factoryBales.id })
    .from(factoryBales)
    .innerJoin(customerOrderBales, eq(customerOrderBales.baleId, factoryBales.id))
    .where(eq(customerOrderBales.orderId, orderId))
    .orderBy(factoryBales.id)
    .for("update", { of: factoryBales });
  if (bales.length === 0) return;
  const baleIds = bales.map((bale) => bale.id);

  const taken = await findBaleOnAnotherOrder(tx, baleIds, orderId);
  if (taken) {
    const bale = taken.baleReference || `#${taken.baleId}`;
    throw new HttpError(409, `Cannot restore: bale ${bale} is already on order #${taken.orderId}`);
  }

  await transitionFactoryBalesTx(tx, {
    companyId: order.companyId,
    baleIds,
    fromStatuses: ["IN_STOCK"],
    toStatus: "RESERVED_FOR_ORDER",
  });
}
