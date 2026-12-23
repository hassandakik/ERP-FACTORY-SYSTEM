import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { parsePlan } from "../../routes/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesParsePlan";
import { readSource } from "../../routes/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesReadSource";
import { validateOrder } from "../../routes/factory/customer-orders/loading-dispatch-allocation/allocationChecks";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
export const dispatchSchemas = {
  create: closedObject({ orderId: id, tripNumber: id, notes: { type: "string", minLength: 1, maxLength: 300 } }),
  edit: closedObject({
    orderId: id,
    dispatchId: id,
    lines: {
      type: "array",
      minItems: 1,
      maxItems: 250,
      items: closedObject({ articleCode: { type: "string", minLength: 1, maxLength: 50 }, expectedQty: id }),
    },
  }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function loadDispatchOrder(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "create" | "edit",
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId, tripNumber, notes, dispatchId, lines } = input as {
    orderId: number;
    tripNumber: number;
    notes: string;
    dispatchId: number;
    lines: Json;
  };
  const params = [companyId, orderId];
  const order = (
    await db.query<{ status: string; container: string | null; customer: number }>(
      `select o.status,o.container_number as container,o.customer_id as customer from customer_orders o
 join customers c on c.company_id=o.company_id and c.id=o.customer_id and c.deleted_at is null
 where o.company_id=$1 and o.id=$2 and not o.is_hidden and o.deleted_at is null and o.status in ('DRAFT','LOADING','PENDING_VERIFICATION') for update of o`,
      params
    )
  ).rows[0];
  if (!order) reject();
  async function event(trip: number, kind: string, data: unknown) {
    await db.query(
      "insert into factory_loading_dispatch_events(company_id,order_id,dispatch_id,event_type,actor_user_id,actor_username,event_data) values($1,$2,$3,$4,$5,$6,$7::jsonb)",
      [...params, trip, kind, userId, actor.username, JSON.stringify(data)]
    );
  }
  return {
    db,
    userId,
    companyId,
    action,
    tx,
    actor,
    orderId,
    tripNumber,
    notes,
    dispatchId,
    lines,
    params,
    order,
    event,
  };
}
export async function dispatchPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "create" | "edit",
  input: Json
) {
  const dispatchOrderState = await loadDispatchOrder(db, userId, companyId, action, input);
  const { tx, actor, orderId, tripNumber, notes, dispatchId, lines, params, order, event } = dispatchOrderState;
  if (action === "create") {
    const duplicate = await db.query(
      "select 1 from factory_loading_dispatches where company_id=$1 and order_id=$2 and dispatch_number=$3",
      [...params, tripNumber]
    );
    if (duplicate.rowCount || !notes.trim()) reject();
    async function apply() {
      const result = await db.query<{ id: number }>(
        `insert into factory_loading_dispatches(company_id,order_id,container_number_snapshot,dispatch_number,status,notes,created_by_user_id,created_by_username)
 values($1,$2,$3,$4,'OPEN',$5,$6,$7) returning id`,
        [...params, order.container, tripNumber, notes, userId, actor.username]
      );
      const trip = Number(result.rows[0].id);
      if (!Number.isSafeInteger(trip) || trip <= 0) reject();
      await event(trip, "CREATED", { dispatchNumber: tripNumber });
      return "dispatch-create-" + companyId + "-" + trip;
    }
    return { summary: order, revision: JSON.stringify(order), apply };
  }
  const plan = parsePlan({ lines, baleIds: [], autoAssignBales: false });
  const source = await readSource(tx, companyId, orderId, dispatchId, true);
  const { overview } = validateOrder(source, dispatchId, orderId, plan);
  if (!plan.lines.length || source.existingBales.length || source.existingArticles.length || source.scans.length)
    reject();
  const owned = await db.query(
    "select id from factory_bales where company_id=$1 and id=any($2::int[]) and deleted_at is null for share",
    [companyId, source.loaded.map((b) => b.baleId)]
  );
  if (owned.rowCount !== source.loaded.length) reject();
  const targets = plan.lines.map((l) => {
    const found = overview.articles.find((a) => a.articleCode === l.articleCode);
    if (!found) reject();
    return { ...l, name: found.productName, rank: found.priorityRank === 999999 ? null : found.priorityRank };
  });
  async function apply() {
    for (const t of targets) {
      const saved = await db.query(
        `insert into factory_loading_dispatch_expected_articles(company_id,order_id,dispatch_id,article_code,product_name,expected_qty,priority_rank,source,assigned_by_user_id)
 values($1,$2,$3,$4,$5,$6,$7,'MANUAL',$8) returning expected_qty`,
        [...params, dispatchId, t.articleCode, t.name, t.expectedQty, t.rank, userId]
      );
      if (Number(saved.rows[0]?.expected_qty) !== t.expectedQty) reject();
    }
    await event(dispatchId, "TRIP_ALLOCATION_UPDATED", {
      lines: plan.lines,
      exactBales: [],
      addedBales: [],
      removedBales: [],
      autoAssignBales: false,
      loadingPriority: source.priority?.priority ?? null,
    });
    return "dispatch-plan-" + companyId + "-" + dispatchId;
  }
  return {
    summary: { ...order, targets },
    revision: JSON.stringify([source.trip, source.loaded, source.priority]),
    apply,
  };
}
