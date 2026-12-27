import type { DbTransaction } from "../../../../db";
import { recalculateOrderTotals, writeDaybookEntry } from "../../helpers/factoryRecordHelpers";
import { acquireProformaCapacityTransactionLock } from "../proformaCapacityConcurrency";
import { logAudit } from "../../../helpers/auditHelpers";
import { factoryBales, customerOrders, customerOrderBales, customers, factoryDaybookEntries } from "@shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import { emptyBody, emptyQuery, idParams, type RequestSchemas } from "../../../../lib/validateRequest";

type CustomerOrder = typeof customerOrders.$inferSelect;

export const cancelOrderInput = {
  params: idParams,
  query: emptyQuery,
  // No supervisor step-up: cancelling is gated by the factory module/page
  // access policies, and the client never collects credentials. A body that
  // carries supervisor credentials is refused rather than silently ignored,
  // so nobody can believe a password was checked when it was not.
  body: z.strictObject({ txDate: z.string().optional() }).optional(),
} satisfies RequestSchemas;

export const restoreLoadingInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
export const ORDER_CANCEL_CONFLICT = "ORDER_CANCEL_CONFLICT";

export function getOrderIdentifier(order: CustomerOrder, orderId: number): string {
  const orderNumber = (order as CustomerOrder & { orderNumber?: string | null }).orderNumber;
  return orderNumber || `Order #${orderId}`;
}

async function releaseOrderBalesInBulk(tx: DbTransaction, baleIds: number[]): Promise<void> {
  const uniqueBaleIds = [...new Set(baleIds)];
  if (uniqueBaleIds.length === 0) return;

  await tx
    .update(factoryBales)
    .set({ status: "IN_STOCK", updatedAt: new Date() })
    .where(inArray(factoryBales.id, uniqueBaleIds));
}

// Phase 21 (B): written on the cancel's transaction, so a failed audit rolls
// the cancel back (it used to run after commit and be non-fatal).
async function writeCancelAuditTx(
  tx: DbTransaction,
  actor: { userId: string; username: string },
  companyId: number,
  orderId: number,
  order: CustomerOrder
): Promise<void> {
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "update",
      tableName: "factory_customer_orders",
      recordId: orderId,
      recordIdentifier: getOrderIdentifier(order, orderId),
      changes: { status: { old: order.status, new: "CANCELLED" } },
    },
    tx
  );
}

export async function cancelCustomerOrderTx(
  tx: DbTransaction,
  order: CustomerOrder,
  cancelToday: string,
  actor: { userId: string; username: string }
) {
  const { companyId, id: orderId } = order;
  if (!["DRAFT", "LOADING"].includes(order.status)) throw new Error(ORDER_CANCEL_CONFLICT);
  const isV5Loading = Boolean(order.proformaIdUsed && order.status === "LOADING");
  const cancelledBy = actor.username;
  // Same ordering as every other capacity-changing writer: proforma lock
  // first, then order/bale row locks. Cancelling releases this order's
  // bales back to the proforma, so a scan or import racing this cancel
  // must wait and re-read capacity rather than measure it mid-release.
  if (order.proformaIdUsed) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: order.proformaIdUsed,
    });
  }

  const orderBales = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, orderId));
  const baleIds = orderBales.map((row) => row.baleId);

  if (isV5Loading) {
    await tx.execute(
      sql`INSERT INTO customer_order_bales_history
                  (original_id, order_id, bale_id, bale_reference, location_id,
                   weight, article_code, bale_name, price_used, scanned_by)
                SELECT id, order_id, bale_id, bale_reference, location_id,
                       weight, article_code, bale_name, price_used, scanned_by
                FROM customer_order_bales
                WHERE order_id = ${orderId}`
    );
  }

  await releaseOrderBalesInBulk(tx, baleIds);

  if (isV5Loading) {
    await tx.delete(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
    await recalculateOrderTotals(tx, orderId);
  }

  const [cancelledOrder] = await tx
    .update(customerOrders)
    .set({ status: "CANCELLED", updatedAt: new Date() })
    .where(
      and(
        eq(customerOrders.id, orderId),
        eq(customerOrders.companyId, companyId),
        eq(customerOrders.status, order.status)
      )
    )
    .returning();

  if (!cancelledOrder) {
    throw new Error(ORDER_CANCEL_CONFLICT);
  }

  const [cancelCustomer] = await tx
    .select({ legalName: customers.legalName })
    .from(customers)
    .where(eq(customers.id, order.customerId));

  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        eq(factoryDaybookEntries.txType, "ORDER_CANCELLED"),
        eq(factoryDaybookEntries.referenceId, orderId)
      )
    );

  await writeDaybookEntry(tx, {
    companyId,
    txDate: cancelToday,
    txType: "ORDER_CANCELLED",
    referenceId: orderId,
    description: isV5Loading
      ? `V5 container cancelled: ${cancelCustomer?.legalName || "Customer"}, ${orderBales.length} bale link${orderBales.length !== 1 ? "s" : ""} removed. Cancelled by: ${cancelledBy}.`
      : `Order cancelled: ${cancelCustomer?.legalName || "Customer"}, ${orderBales.length} bale${orderBales.length !== 1 ? "s" : ""} released`,
  });

  await writeCancelAuditTx(tx, actor, companyId, orderId, order);
  return cancelledOrder;
}
