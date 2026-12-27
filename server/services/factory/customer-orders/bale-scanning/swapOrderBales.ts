import { db } from "../../../../db";
import { lockCustomerOrderTx, syncOrderTotalsTx } from "../shared/orderChargeLedger";
import { factoryBales, customerOrderBales, customerOrderBaleRemovals } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { recalculateOrderTotals } from "../../helpers/factoryRecordHelpers";

interface SwapOrderBalesInput {
  companyId: number;
  order: { id: number };
  currentBale: {
    id: number;
    status: string;
    referenceNumber: string;
    articleCode: string | null;
    productName: string | null;
    weightKg: string;
  };
  replacementBale: {
    id: number;
    referenceNumber: string;
    weightKg: string;
    articleCode: string | null;
    productName: string | null;
  };
  orderBale: { id: number };
  userId: string | null;
  username: string | null;
}

export function swapOrderBales({
  companyId,
  order,
  currentBale,
  replacementBale,
  orderBale,
  userId,
  username,
}: SwapOrderBalesInput) {
  return db.transaction(async (tx) => {
    // Phase 22 (C), DI7: the order row is locked before the order changes,
    // and both bales are re-read locked so a concurrent swap or scan of the
    // same bale cannot slip in between the checks above and the writes.
    await lockCustomerOrderTx(tx, companyId, order.id);
    const lockedBales = await tx
      .select({ id: factoryBales.id, status: factoryBales.status })
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, [currentBale.id, replacementBale.id])))
      .for("update");
    const lockedStatus = new Map(lockedBales.map((row) => [row.id, row.status]));
    if (
      lockedStatus.get(currentBale.id) !== currentBale.status ||
      lockedStatus.get(replacementBale.id) !== "IN_STOCK"
    ) {
      throw new Error("The bales changed while the swap was being prepared; reload and try again");
    }

    // 5. Update customerOrderBales to point to the replacement bale (keep priceUsed unchanged)
    await tx
      .update(customerOrderBales)
      .set({
        baleId: replacementBale.id,
        baleReference: replacementBale.referenceNumber,
        weight: replacementBale.weightKg,
        articleCode: replacementBale.articleCode || null,
        baleName: replacementBale.productName || null,
      })
      .where(eq(customerOrderBales.id, orderBale.id));

    // 6. Return current bale to IN_STOCK
    await tx
      .update(factoryBales)
      .set({ status: "IN_STOCK", updatedAt: new Date() })
      .where(eq(factoryBales.id, currentBale.id));

    // 7. Set replacement bale to the same status as the current bale
    await tx
      .update(factoryBales)
      .set({ status: currentBale.status, updatedAt: new Date() })
      .where(eq(factoryBales.id, replacementBale.id));

    // 8. Audit log
    await tx.insert(customerOrderBaleRemovals).values({
      orderId: order.id,
      baleId: currentBale.id,
      referenceNumber: currentBale.referenceNumber,
      articleCode: currentBale.articleCode || null,
      productName: currentBale.productName || null,
      weightKg: currentBale.weightKg,
      removedByUserId: userId,
      removedByUsername: username
        ? `${username} (swapped → ${replacementBale.referenceNumber})`
        : `swap → ${replacementBale.referenceNumber}`,
    });

    // 9. Recalculate order totals
    await recalculateOrderTotals(tx, order.id);

    // 10. The invoice's customer balance (FINALIZED, row locked), the INVOICE /
    // ORDER_VERIFIED daybook row and the invoice journal follow the new total
    // in this transaction (phase 22 C; the balance was read and rewritten
    // with no lock, as a float).
    await syncOrderTotalsTx(tx, companyId, order.id);
  });
}
