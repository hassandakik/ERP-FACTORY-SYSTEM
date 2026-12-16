import { and, eq } from "drizzle-orm";
import { approvalRequests, customerOrders, notifications, userCompanyRoles, users } from "@shared/schema";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { logAudit } from "../../routes/helpers/auditHelpers";

export const IGNORE_PROFORMA_ACTION = "factory_ignore_proforma_v1";
const TARGET_TABLE = "customer_orders";
const EVENT = "FACTORY_IGNORE_PROFORMA_APPROVAL";
const APPROVER_ROLES = ["Admin", "Owner"];

type Scope = { companyId: number; orderId: number; userId: string };
type Order = typeof customerOrders.$inferSelect;
type Actor = { id: string; username: string; role: string };
type Decision = "approve" | "reject";

function approvalScope(scope: Pick<Scope, "companyId" | "orderId">) {
  return and(
    eq(approvalRequests.companyId, scope.companyId),
    eq(approvalRequests.targetRecordId, scope.orderId),
    eq(approvalRequests.targetTable, TARGET_TABLE),
    eq(approvalRequests.actionType, IGNORE_PROFORMA_ACTION)
  );
}

async function loadActor(reader: DatabaseOrTransaction, scope: Scope): Promise<Actor | undefined> {
  const [actor] = await reader
    .select({ id: users.id, username: users.username, role: userCompanyRoles.role })
    .from(users)
    .innerJoin(userCompanyRoles, eq(userCompanyRoles.userId, users.id))
    .where(and(eq(users.id, scope.userId), eq(users.active, true), eq(userCompanyRoles.companyId, scope.companyId)))
    .limit(1);
  return actor;
}

function canReview(actor: Actor) {
  return APPROVER_ROLES.includes(actor.role);
}

// Normal loading permissions and company membership still apply; no per-loading approval is needed.
export async function canIgnoreProforma(scope: Scope) {
  return Boolean(await loadActor(db, scope));
}

function isScannable(order: Order) {
  return (
    !order.deletedAt &&
    (order.status === "DRAFT" ||
      order.status === "LOADING" ||
      (order.status === "PENDING_VERIFICATION" && !order.proformaIdUsed))
  );
}

async function loadOrder(reader: DatabaseOrTransaction, scope: Scope) {
  const [order] = await reader
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.companyId, scope.companyId), eq(customerOrders.id, scope.orderId)));
  return order;
}

async function lockOrder(tx: DbTransaction, scope: Scope) {
  const [order] = await tx
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.companyId, scope.companyId), eq(customerOrders.id, scope.orderId)))
    .for("update");
  return order;
}

function orderLabel(order: Order) {
  return order.containerNumber ? `${order.containerNumber} (loading #${order.id})` : `loading #${order.id}`;
}

async function notify(
  tx: DbTransaction,
  scope: Scope,
  requestId: number,
  recipientIds: string[],
  title: string,
  message: string,
  suffix: string
) {
  if (!recipientIds.length) return;
  await tx
    .insert(notifications)
    .values(
      [...new Set(recipientIds)].map((recipientUserId) => ({
        recipientUserId,
        companyId: scope.companyId,
        eventType: EVENT,
        entityType: "customer_order",
        entityId: scope.orderId,
        triggeredByUserId: scope.userId,
        idempotencyKey: `${EVENT}:${requestId}:${suffix}`,
        title,
        message,
      }))
    )
    .onConflictDoNothing();
}

export async function ignoreProformaApprovalState(scope: Scope) {
  const actor = await loadActor(db, scope);
  const order = await loadOrder(db, scope);
  if (!actor || !order || !isScannable(order)) return null;
  return { allowed: true, canReview: false, status: "none", pending: [] };
}

// Compatibility for older clients: no approval record or notification is created.
export async function requestIgnoreProforma(scope: Scope) {
  const order = await loadOrder(db, scope);
  const actor = await loadActor(db, scope);
  return actor && order && isScannable(order) ? "approved" as const : "unavailable" as const;
}

// Existing historical requests remain reviewable through the legacy API only.
export async function reviewIgnoreProforma(scope: Scope, requestId: number, decision: Decision) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, scope);
    const actor = await loadActor(tx, scope);
    if (!actor || !canReview(actor)) return "forbidden" as const;
    if (!order || !isScannable(order)) return "unavailable" as const;
    const [request] = await tx
      .select()
      .from(approvalRequests)
      .where(and(approvalScope(scope), eq(approvalRequests.id, requestId), eq(approvalRequests.status, "pending")));
    if (!request || request.requestedByUserId === actor.id) return "not_pending" as const;
    const status = decision === "approve" ? "approved" : "rejected";
    const [updated] = await tx
      .update(approvalRequests)
      .set({
        status,
        reviewedByUserId: actor.id,
        reviewedByUsername: actor.username,
        reviewedAt: new Date(),
      })
      .where(and(approvalScope(scope), eq(approvalRequests.id, requestId), eq(approvalRequests.status, "pending")))
      .returning();
    if (!updated) return "not_pending" as const;
    await notify(
      tx,
      scope,
      requestId,
      [request.requestedByUserId],
      `Ignore Proforma ${status}`,
      `${actor.username} ${status} your Ignore Proforma request for ${orderLabel(order)}.`,
      status
    );
    await logAudit(
      {
        userId: actor.id,
        username: actor.username,
        companyId: scope.companyId,
        action: "update",
        tableName: "approval_requests",
        recordId: requestId,
        recordIdentifier: IGNORE_PROFORMA_ACTION,
        changes: { status: { old: "pending", new: status } },
      },
      tx
    );
    return status;
  });
}
