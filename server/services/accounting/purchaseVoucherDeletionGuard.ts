import { and, eq } from "drizzle-orm";
import { purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";

export const LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE =
  "This purchase voucher belongs to a purchase order. Use the purchase-order or container reversal workflow so inventory and supplier balances stay synchronized.";

/**
 * A standalone daybook deletion must not retire the accounting document while
 * leaving the source purchase order active. This is a read-only guard on the
 * caller's transaction; the source-owned reversal workflow remains unchanged.
 */
export async function assertStandalonePurchaseVoucherDeletionTx(
  tx: DbTransaction,
  companyId: number,
  voucher: { id: number; voucherType: string }
): Promise<void> {
  if (voucher.voucherType !== "Purchase") return;

  const [linkedOrder] = await tx
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.companyId, companyId), eq(purchaseOrders.voucherId, voucher.id)))
    .limit(1);

  if (linkedOrder) {
    throw new HttpError(409, LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE);
  }
}
