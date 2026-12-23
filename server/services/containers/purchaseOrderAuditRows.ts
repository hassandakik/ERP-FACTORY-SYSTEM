import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { purchaseOrders, poLineItems } from "@shared/schema";
export async function purchaseOrderAuditRows(tx: DbTransaction, id: number) {
  const [updatedRow] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
  const newLineItems = await tx.select().from(poLineItems).where(eq(poLineItems.poId, id));
  return { updatedRow, newLineItems };
}
