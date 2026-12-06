import { and, eq, sql } from "drizzle-orm";
import { retailStockMovements } from "@shared/schema";
import type { DbTransaction } from "../../db";

/** Generic accounting corrections cannot detach a tracked POS journal from
 * its piece allocation. The normal POS return/cancellation owns the reversal. */
export async function isTrackedRetailPosVoucherTx(
  tx: DbTransaction,
  companyId: number,
  voucher: { sourceModule?: string | null; voucherNumber?: string | null }
) {
  if (voucher.sourceModule !== "Retail") return false;
  const match = /^RETAIL-(SALE|RETURN|CANCEL)-(\d+)$/.exec(voucher.voucherNumber ?? "");
  if (!match) return false;
  const type = match[1],
    referenceId = match[2];
  const [found] = await tx
    .select({ id: retailStockMovements.id })
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.referenceType, type === "RETURN" ? "retail_pos_return" : "retail_pos_sale"),
        eq(retailStockMovements.referenceId, referenceId),
        eq(
          retailStockMovements.movementType,
          type === "RETURN" ? "return" : type === "CANCEL" ? "cancellation" : "sale"
        ),
        type === "SALE"
          ? sql`${retailStockMovements.metadata} ? 'sackAllocation'`
          : sql`${retailStockMovements.metadata} ? 'sackReturnAllocation'`
      )
    )
    .limit(1);
  return Boolean(found);
}
