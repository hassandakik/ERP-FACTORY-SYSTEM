import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { linkOrderProformaTx } from "../../routes/factory/customer-orders/order-crud/linkProformaAtomic";
import { acquireProformaCapacityTransactionLock } from "../../routes/factory/customer-orders/proformaCapacityConcurrency";
import { closeDispatchTx } from "../../routes/factory/customer-orders/loading-dispatch-lifecycle/registerLoadingDispatchCloseRoute";
import { loadFactoryLoadingDispatchComparisonSnapshot } from "../../routes/factory/customer-orders/loadingDispatchComparisonRoutes";
import {
  evaluate,
  reason,
  supervisor,
  writable,
} from "../../routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleHelpers";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
export const linkSchema = closedObject({ orderId: id, proformaId: { ...id, minimum: 0 } });
export const closeSchema = closedObject({
  orderId: id,
  dispatchId: id,
  discrepancyReason: { type: "string", maxLength: 1000 },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export async function linkPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId, proformaId: target } = input as { orderId: number; proformaId: number };
  const proformaId = target || null;
  if (proformaId) await acquireProformaCapacityTransactionLock(tx, { companyId, proformaId });
  const [order] = (
    await db.query(
      "select * from customer_orders where company_id=$1 and id=$2 and deleted_at is null and status='LOADING' for update",
      [companyId, orderId]
    )
  ).rows;
  if (!order || order.proforma_id_used === proformaId) reject();
  const next = proformaId
    ? (
        await db.query(
          "select * from customer_proformas where company_id=$1 and id=$2 and customer_id=$3 and is_active and deleted_at is null for share",
          [companyId, proformaId, order.customer_id]
        )
      ).rows[0]
    : null;
  if (proformaId && !next) reject();
  const lines = (
    await db.query("select * from customer_order_expected_lines where order_id=$1 order by id for update", [orderId])
  ).rows;
  async function apply() {
    await linkOrderProformaTx(tx, { companyId, orderId, proformaId });
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "customer_orders",
        recordId: orderId,
        recordIdentifier: order.invoice_number,
        changes: {
          proformaIdUsed: { old: order.proforma_id_used, new: proformaId },
          expectedLines: { old: lines.length, new: 0 },
        },
      },
      tx
    );
    return "proforma-link-" + companyId + "-" + orderId + "-" + target;
  }
  return {
    summary: {
      invoice: order.invoice_number,
      from: order.proforma_id_used,
      to: next?.name ?? null,
      expectedLinesToClear: lines.length,
    },
    revision: JSON.stringify([order, next, lines]),
    apply,
  };
}
export async function closePlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId, dispatchId, discrepancyReason } = input as {
    orderId: number;
    dispatchId: number;
    discrepancyReason: string;
  };
  const scope = { ...actor, companyId, orderId, dispatchId, role: "Admin" };
  if (!writable(scope.role)) reject();
  const snapshot = await loadFactoryLoadingDispatchComparisonSnapshot(tx, companyId, orderId, dispatchId);
  if (!snapshot || "notFoundTrip" in snapshot) reject();
  const review = evaluate(snapshot, dispatchId);
  const note = reason(discrepancyReason, 10);
  if (review.status !== "OPEN" || !review.hasAnyScans || (review.needsApproval && (!supervisor(scope.role) || !note)))
    reject();
  async function apply() {
    const result = await closeDispatchTx(tx, scope, review.fingerprint, note);
    return "trip-closed-" + companyId + "-" + result.closureId;
  }
  return {
    summary: {
      trip: review.dispatchNumber,
      totals: JSON.stringify(review.summary),
      issues: JSON.stringify(review.issues),
      requiresOverride: review.needsApproval,
    },
    revision: review.fingerprint,
    apply,
  };
}
