import { customerOrderBales, customerOrders } from "@shared/schema";
import { eq, and, inArray, not, isNull } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
export async function hasActiveBaleOrder(tx: DbTransaction, id: number, companyId: number) {
  const [activeOrder] = await tx
    .select({ id: customerOrderBales.id })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrderBales.orderId, customerOrders.id))
    .where(
      and(
        eq(customerOrderBales.baleId, id),
        eq(customerOrders.companyId, companyId),
        isNull(customerOrders.deletedAt),
        not(inArray(customerOrders.status, ["CANCELLED"]))
      )
    )
    .limit(1);
  return Boolean(activeOrder);
}
