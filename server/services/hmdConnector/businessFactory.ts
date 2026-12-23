import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { assertCustomRecordDeletion } from "../security/customBusinessActionGate";
import { masterActor } from "./businessDelegation";
import { and, eq, isNull } from "drizzle-orm";
import { customerOrders } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { releaseDeletedOrderBales } from "../factory/factoryStockState";
import { pressingHourlyTargetBodySchema } from "../../routes/factory/pressing-report/registerFactoryPressingReportRoutesSchemas";
import {
  savePressingDateHourTarget,
  canEditPressingTargets,
} from "../../routes/factory/pressing-report/pressingHourlyTargetRules";

export const pressingSchema = closedObject({
  day: { type: "string", minLength: 10, maxLength: 10 },
  hour: { type: "integer", minimum: 7, maximum: 16 },
  targetKgPerHour: { type: "number", minimum: 0, maximum: 100000 },
});
function conflict(): never {
  throw new SecurityFault("approval_conflict");
}
export async function pressingPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const target = pressingHourlyTargetBodySchema.parse(input);
  if (!("day" in target) || !canEditPressingTargets("Admin", false)) conflict();
  const { day, hour, targetKgPerHour } = target;
  await db.query("select pg_advisory_xact_lock(hashtext('pressing-hour-target'),$1::int)", [companyId]);
  async function read() {
    const result = await db.query<{ id: number; value: string | null }>(
      "select id,extra_settings->'pressingHourlyTargetsByDateKg'->$2::text->>$3::text as value from factory_settings where company_id=$1 for update",
      [companyId, day, String(hour)]
    );
    return result.rows[0];
  }
  const previous = await read();
  if (previous?.value != null && Number(previous.value) === targetKgPerHour) conflict();
  const summary = { previousTarget: previous?.value ?? null, day, hour, targetKgPerHour };
  async function apply() {
    await savePressingDateHourTarget(db, { companyId, day, hour, targetKgPerHour });
    const saved = await read();
    if (saved?.value == null || Number(saved.value) !== targetKgPerHour) conflict();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "factory_settings",
        recordId: saved.id,
        recordIdentifier: day + "-" + hour,
        changes: { targetKgPerHour: { old: summary.previousTarget, new: targetKgPerHour } },
      },
      tx
    );
    return "target-" + companyId + "-" + day + "-" + hour;
  }
  return { summary, revision: JSON.stringify(previous ?? null), apply };
}
export async function removeOrderPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  input: Json,
  resource: string
) {
  const tx = connectorTransaction(db),
    actor = await masterActor(tx, companyId, userId, { resource: resource, action: "delete", body: input });
  const { orderId } = input as { orderId: number };
  const o = customerOrders;
  const scope = and(
    eq(o.companyId, companyId),
    eq(o.id, orderId),
    eq(o.status, "DRAFT"),
    eq(o.isHidden, false),
    isNull(o.deletedAt)
  );
  const [order] = await tx.select().from(o).where(scope).for("update");
  if (!order || order.locationId || order.proformaIdUsed || order.totalQtyBales || Number(order.grandTotal) !== 0)
    conflict();
  if (!hasRolePermission(actor.role, "company.admin"))
    await assertCustomRecordDeletion(tx, {
      companyId,
      userId,
      resource: "factory.customer_orders",
      recordDate: order.orderDate,
    });
  const linked = await db.query(
    "select 1 from customer_order_bales where order_id=$1 union all select 1 from customer_order_charges where order_id=$1 limit 1",
    [orderId]
  );
  if (linked.rowCount) conflict();
  const summary = {
    invoice: order.invoiceNumber,
    orderId,
    customerId: order.customerId,
    date: order.orderDate,
    effect: "soft-delete draft",
  };
  async function apply() {
    await releaseDeletedOrderBales(tx, companyId, orderId);
    const [removed] = await tx.update(o).set({ deletedAt: new Date(), updatedAt: new Date() }).where(scope).returning();
    if (!removed?.deletedAt) conflict();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "delete",
        tableName: "factory_customer_orders",
        recordId: orderId,
        recordIdentifier: "Order #" + orderId,
        changes: { status: { old: order.status, new: "deleted" } },
      },
      tx
    );
    return "order-delete-" + companyId + "-" + orderId;
  }
  return { summary, revision: JSON.stringify(order), apply };
}
