import { and, eq, inArray } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";

/** Call while holding the same order/dispatch/financial locks as reservation.
 * A source claim is never removed by an ordinary Factory reversal or export.
 */
export async function hasRetailSackClaimTx(tx: DbTransaction, companyId: number, financialId: number) {
  const [claim] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        inArray(retailStockOperations.operationType, ["sack_factory_claim", "sack_combined_trip_credit"]),
        eq(retailStockOperations.referenceId, String(financialId))
      )
    )
    .limit(1);
  return Boolean(claim);
}
