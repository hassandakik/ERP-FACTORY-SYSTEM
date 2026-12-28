/** Status moves of all the bales on one customer order, together or not at all. */
import { and, eq, ne } from "drizzle-orm";
import { customerOrderBales, factoryBales } from "@shared/schema";
import type { DbTransaction } from "../../../../db";
import { transitionFactoryBalesTx } from "../../factoryStockState";

export interface OrderOfCompany {
  companyId: number;
  orderId: number;
}

/** Marks the order's bales SOLD where they are not already; returns how many changed. */
export async function sellOrderBalesTx(tx: DbTransaction, { companyId, orderId }: OrderOfCompany): Promise<number> {
  const unsold = await tx
    .select({ id: factoryBales.id })
    .from(customerOrderBales)
    .innerJoin(factoryBales, eq(factoryBales.id, customerOrderBales.baleId))
    .where(and(eq(customerOrderBales.orderId, orderId), ne(factoryBales.status, "SOLD")));
  const baleIds = unsold.map((bale) => bale.id);
  return (await transitionFactoryBalesTx(tx, { companyId, baleIds, toStatus: "SOLD" })).length;
}

/** The order is open again: its SOLD bales go back to RESERVED_FOR_ORDER, so they can be re-scanned or edited. */
export async function reopenOrderBalesTx(tx: DbTransaction, { companyId, orderId }: OrderOfCompany): Promise<void> {
  const bales = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, orderId));
  await transitionFactoryBalesTx(tx, {
    companyId,
    baleIds: bales.map((bale) => bale.baleId),
    fromStatuses: ["SOLD"],
    toStatus: "RESERVED_FOR_ORDER",
  });
}
