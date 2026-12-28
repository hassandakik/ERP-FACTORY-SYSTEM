import { db } from "../../../../db";
import { eq } from "drizzle-orm";
import { lockCustomerOrderTx, syncOrderTotalsTx } from "../shared/orderChargeLedger";
import { customerOrderBales, customerOrderBaleRemovals } from "@shared/schema";
import { recalculateOrderTotals } from "../../helpers/factoryRecordHelpers";
import { reversePriorityAllocationForDeletedBaleTx } from "../priority-auto-allocation/priorityAutoAllocation";
import { transitionFactoryBalesTx } from "../../factoryStockState";
import { lockCompany } from "../../../../lib/companyLocks";

interface ReturnOrderBaleToStockInput {
  companyId: number;
  orderId: number;
  orderBale: { id: number };
  baleId: number;
  bale: { referenceNumber: string; articleCode: string | null; productName: string | null; weightKg: string };
  userId: string | null;
  username: string | null;
}

export function returnOrderBaleToStock({
  companyId,
  orderId,
  orderBale,
  baleId,
  bale,
  userId,
  username,
}: ReturnOrderBaleToStockInput) {
  return db.transaction(async (tx) => {
    await lockCompany(tx, "priorityScan", companyId);
    // Phase 22 (C), DI7: the order row is locked before it changes.
    await lockCustomerOrderTx(tx, companyId, orderId);
    // 5. Remove from customer_order_bales
    await tx.delete(customerOrderBales).where(eq(customerOrderBales.id, orderBale.id));

    // 6. Return bale to IN_STOCK
    await transitionFactoryBalesTx(tx, { companyId, baleIds: [baleId], toStatus: "IN_STOCK" });

    // 7. Audit log
    await tx.insert(customerOrderBaleRemovals).values({
      orderId,
      baleId,
      referenceNumber: bale.referenceNumber,
      articleCode: bale.articleCode || null,
      productName: bale.productName || null,
      weightKg: bale.weightKg,
      removedByUserId: userId,
      removedByUsername: username,
    });

    // 8. Recalculate order totals (regenerates order lines + grand total)
    await recalculateOrderTotals(tx, orderId);
    await reversePriorityAllocationForDeletedBaleTx(tx, {
      companyId,
      baleId,
      detachedOrderId: orderId,
      actor: String(username || userId || "unknown"),
      actorId: userId,
      reason: "Bale returned to stock",
    });

    // 9. The invoice's customer balance (FINALIZED, row locked), the INVOICE /
    // ORDER_VERIFIED daybook row and the invoice journal follow the new total
    // in this transaction (phase 22 C; was an unlocked float rewrite).
    await syncOrderTotalsTx(tx, companyId, orderId);
  });
}
