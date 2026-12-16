// Extracted from ./centralPaymentReceiptDeleteRoute.ts
import { eq } from "drizzle-orm";
import { salesItems } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";

// Called with both the pool handle and a transaction handle, which share the
// select surface this probe uses.
export async function countSalesItems(connection: DatabaseOrTransaction, voucherId: number): Promise<number> {
  const rows = await connection
    .select({ id: salesItems.id })
    .from(salesItems)
    .where(eq(salesItems.voucherId, voucherId))
    .limit(1);
  return rows.length;
}
