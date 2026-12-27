// Extracted from ./recordOrderBaleScan.ts
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { customerOrders } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import type { BaleScanContext, BaleScanStop, BaleScanTx } from "./orderBaleScanTypes";

/** Takes the scan's locks and re-checks the order under them. */
export async function lockOrderForBaleScanTx(
  tx: BaleScanTx,
  {
    companyId,
    isPriorityScan,
    order,
    orderId,
  }: Pick<BaleScanContext, "companyId" | "isPriorityScan" | "order" | "orderId">
): Promise<BaleScanStop | { done: false }> {
  // Priority Scan serializes queue routing before taking any proforma
  // capacity locks. Config edits use the same priority -> proforma order.
  // Normal loading scans keep their established proforma-first path.
  if (isPriorityScan) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
  }

  if (order.proformaIdUsed) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: order.proformaIdUsed,
    });
  }

  // Re-read the order under the lock: the checks above ran before it was
  // held, so a finalization or cancellation could have landed in between.
  const [currentOrder] = await tx
    .select({
      status: customerOrders.status,
      proformaIdUsed: customerOrders.proformaIdUsed,
      deletedAt: customerOrders.deletedAt,
    })
    .from(customerOrders)
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)))
    .for("update");
  if (!currentOrder || currentOrder.deletedAt) {
    return { done: true as const, value: { ok: false, httpStatus: 404, body: { message: "Order not found" } } };
  }
  if (!["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(currentOrder.status)) {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: { message: "Can only add bales to DRAFT, LOADING, or PENDING_VERIFICATION orders" },
      },
    };
  }
  if (currentOrder.proformaIdUsed && currentOrder.status === "PENDING_VERIFICATION") {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: { message: "Cannot add bales to a V5 order that is already in PENDING_VERIFICATION" },
      },
    };
  }
  if (!isPriorityScan && currentOrder.proformaIdUsed !== order.proformaIdUsed) {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 409,
        body: { message: "Loading proforma changed while scanning. Refresh the loading and scan again." },
      },
    };
  }
  if (
    isPriorityScan &&
    (currentOrder.status !== "LOADING" ||
      !currentOrder.proformaIdUsed ||
      currentOrder.proformaIdUsed !== order.proformaIdUsed)
  ) {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 409,
        body: {
          code: "PRIORITY_SCAN_ROUTE_CHANGED",
          message: "Priority Scan loading changed while the reference was routing. Scan again.",
        },
      },
    };
  }

  return { done: false as const };
}
