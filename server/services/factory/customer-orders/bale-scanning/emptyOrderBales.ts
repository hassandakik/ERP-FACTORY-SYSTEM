import { db } from "../../../../db";
import { sql, eq, and, inArray } from "drizzle-orm";
import {
  PRIORITY_SCAN_LOCK_NAMESPACE,
  reactivateAutoCompletedPriorityLoadingsLockedTx,
} from "../priority-scan-queue/priorityScanQueue";
import { lockCustomerOrderTx } from "../shared/orderChargeLedger";
import { hasLiveFinancialTripTx } from "../../dispatchTripFinancialGuards";
import { DispatchReconciliationRefusal } from "./emptyContainerInput";
import { acquireProformaCapacityTransactionLock } from "../proformaCapacityConcurrency";
import { customerOrderBales, factoryBales, customerOrderBaleRemovals } from "@shared/schema";
import { recalculateOrderTotals } from "../../helpers/factoryRecordHelpers";
import { reversePriorityAllocationForDeletedBaleTx } from "../priority-auto-allocation/priorityAutoAllocation";

interface EmptyOrderBalesInput {
  companyId: number;
  orderId: number;
  order: { proformaIdUsed: number | null };
  userId: string | null;
  username: string | null;
}

export function emptyOrderBales({ companyId, orderId, order, userId, username }: EmptyOrderBalesInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
    // Emptied containers would release shipped goods to stock. Serialize
    // with the same parent lock as trip financial posting and reject that.
    await lockCustomerOrderTx(tx, companyId, orderId);
    if (await hasLiveFinancialTripTx(tx, companyId, orderId)) {
      throw new DispatchReconciliationRefusal(
        409,
        "Financially posted dispatch trips cannot be emptied. Reverse their accounting first."
      );
    }
    if (order.proformaIdUsed) {
      await acquireProformaCapacityTransactionLock(tx, {
        companyId,
        proformaId: order.proformaIdUsed,
      });
    }

    // Delete the order links first and use RETURNING so concurrent requests
    // cannot both claim the same scanned bales.
    const removedLinks = await tx.delete(customerOrderBales).where(eq(customerOrderBales.orderId, orderId)).returning({
      id: customerOrderBales.id,
      baleId: customerOrderBales.baleId,
    });

    if (removedLinks.length === 0) {
      await recalculateOrderTotals(tx, orderId);
      return 0;
    }

    const baleIds = removedLinks.map((row) => row.baleId);
    const baleDetails = await tx
      .select()
      .from(factoryBales)
      .where(and(inArray(factoryBales.id, baleIds), eq(factoryBales.companyId, companyId)));

    await tx
      .update(factoryBales)
      .set({ status: "IN_STOCK", updatedAt: new Date() })
      .where(and(inArray(factoryBales.id, baleIds), eq(factoryBales.companyId, companyId)));

    if (baleDetails.length > 0) {
      await tx.insert(customerOrderBaleRemovals).values(
        baleDetails.map((bale) => ({
          orderId,
          baleId: bale.id,
          referenceNumber: bale.referenceNumber,
          articleCode: bale.articleCode || null,
          productName: bale.productName || null,
          weightKg: bale.weightKg,
          removedByUserId: userId,
          removedByUsername: username,
        }))
      );
    }

    await recalculateOrderTotals(tx, orderId);
    for (const row of removedLinks) {
      await reversePriorityAllocationForDeletedBaleTx(tx, {
        companyId,
        baleId: row.baleId,
        detachedOrderId: orderId,
        actor: String(username || userId || "unknown"),
        actorId: userId,
        reason: "Loading emptied",
        deferQueueRecovery: true,
      });
    }
    await reactivateAutoCompletedPriorityLoadingsLockedTx(tx, companyId, [orderId]);
    return removedLinks.length;
  });
}
