import { and, eq, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../../db";
import { tripFinancialSchemaInstalledTx } from "../../../../services/factory/dispatchTripFinancialGuards";
import { resultRows } from "../../../../lib/queryResult";
import { customerOrders, customerProformas } from "@shared/schema";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { guardExistingOrderProformaLink } from "../../../../services/factory/customer-orders/proformaCapacityWriteGuards";

export class LinkOrderProformaError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "LinkOrderProformaError";
  }
}

export interface LinkOrderProformaInput {
  companyId: number;
  orderId: number;
  proformaId: number | null;
}

/**
 * Link/unlink a LOADING order atomically.
 *
 * A link added after an order is already in LOADING state is a reusable
 * pricing/reference association. It must not manufacture a per-container
 * quantity plan from the master proforma. Explicit container plans are created
 * earlier by the V5 DRAFT allocation flows in customer_order_expected_lines.
 *
 * Re-linking to the exact same proforma is a no-op so an existing planned
 * container never loses its customized expected quantities just because the
 * user saves the same link again.
 */
export async function linkOrderProformaAtomically(input: LinkOrderProformaInput) {
  return db.transaction((tx) => linkOrderProformaTx(tx, input));
}
async function lockProformaOrder(tx: DbTransaction, input: LinkOrderProformaInput) {
  if (input.proformaId) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId: input.companyId,
      proformaId: input.proformaId,
    });
  }

  const [order] = await tx
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.id, input.orderId), eq(customerOrders.companyId, input.companyId)))
    .for("update");
  if (!order || order.deletedAt) throw new LinkOrderProformaError("Order not found", 404);
  if (order.status !== "LOADING") {
    throw new LinkOrderProformaError("Can only link a proforma to a LOADING order");
  }

  // A reference-only link never changes signed trip bales or vouchers.
  // Do not allow it to invalidate an already signed all-truck reconciliation.
  if (order.proformaIdUsed !== input.proformaId && (await tripFinancialSchemaInstalledTx(tx))) {
    const [locked] = resultRows(
      await tx.execute(sql`
        SELECT (
          EXISTS (SELECT 1 FROM factory_dispatch_order_consolidations c
                   WHERE c.company_id=${input.companyId} AND c.order_id=${input.orderId}
                     AND (c.status='FINALIZED' OR (c.status='DRAFT' AND to_jsonb(c)->>'reconciled_at' IS NOT NULL)))
          OR EXISTS (SELECT 1 FROM factory_dispatch_trip_financials f
                      WHERE f.company_id=${input.companyId} AND f.order_id=${input.orderId}
                        AND f.status='CONSOLIDATED')
        ) AS locked
      `)
    );
    if (locked?.locked === true) {
      throw new LinkOrderProformaError(
        "This loading has a signed or finalized dispatch reconciliation. Correct it before changing proforma.",
        409
      );
    }
  }

  return order;
}
export async function linkOrderProformaTx(tx: DbTransaction, input: LinkOrderProformaInput) {
  const order = await lockProformaOrder(tx, input);
  if (!input.proformaId) {
    await tx.execute(sql`DELETE FROM customer_order_expected_lines WHERE order_id = ${input.orderId}`);
    await tx.update(customerOrders).set({ proformaIdUsed: null }).where(eq(customerOrders.id, input.orderId));
    return { success: true, linked: { orderId: input.orderId, proformaId: null, linesBackfilled: 0 } };
  }

  // Saving the same association must not replace a customized per-container
  // expected plan with the master proforma quantities.
  if (order.proformaIdUsed === input.proformaId) {
    return {
      success: true,
      linked: { orderId: input.orderId, proformaId: input.proformaId, linesBackfilled: 0, unchanged: true },
    };
  }

  const [proforma] = await tx
    .select()
    .from(customerProformas)
    .where(and(eq(customerProformas.id, input.proformaId), eq(customerProformas.companyId, input.companyId)))
    .limit(1);
  if (!proforma || proforma.deletedAt) throw new LinkOrderProformaError("Proforma not found", 404);
  if (!proforma.isActive) throw new LinkOrderProformaError("Proforma is not active");
  const hasCustomerMismatchOrderBelongs = () =>
    order.customerId && proforma.customerId && order.customerId !== proforma.customerId;
  if (hasCustomerMismatchOrderBelongs()) {
    throw new LinkOrderProformaError(
      `Customer mismatch: order belongs to customer #${order.customerId} but proforma belongs to customer #${proforma.customerId}. Cannot link.`
    );
  }
  const guard = await guardExistingOrderProformaLink(tx, {
    companyId: input.companyId,
    proformaId: input.proformaId,
    orderId: input.orderId,
    customerId: order.customerId,
  });
  if (!guard.allowed) throw new LinkOrderProformaError(guard.body.message, guard.status, guard.body);

  // Any plan tied to a different proforma is stale. Clear it, then create the
  // new association as reference-only. If a strict container plan is wanted,
  // it must be allocated explicitly before loading starts.
  await tx.execute(sql`DELETE FROM customer_order_expected_lines WHERE order_id = ${input.orderId}`);
  await tx.update(customerOrders).set({ proformaIdUsed: input.proformaId }).where(eq(customerOrders.id, input.orderId));

  return {
    success: true,
    linked: { orderId: input.orderId, proformaId: input.proformaId, linesBackfilled: 0 },
  };
}
