import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const trip = { orderId: id, dispatchId: id };
export const scanSchemas = {
  create: closedObject({ ...trip, scanCode: { type: "string", minLength: 1, maxLength: 120 } }),
  edit: closedObject({ ...trip, scanId: id, reason: { type: "string", minLength: 3, maxLength: 500 } }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function loadScanDispatch(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof scanSchemas,
  input: Json
) {
  const { username } = await administrator(connectorTransaction(db), companyId, userId);
  const { orderId, dispatchId, scanId, scanCode, reason } = input as {
    orderId: number;
    dispatchId: number;
    scanId?: number;
    scanCode?: string;
    reason?: string;
  };
  const scope = [companyId, orderId, dispatchId];
  const order = await db.query(
    "select status from customer_orders where company_id=$1 and id=$2 and deleted_at is null and status<>'CANCELLED' for update",
    scope.slice(0, 2)
  );
  const dispatch = await db.query(
    "select dispatch_number from factory_loading_dispatches where company_id=$1 and order_id=$2 and id=$3 and status='OPEN' for update",
    scope
  );
  if (!order.rowCount || !dispatch.rowCount) reject();
  const create = action === "create";
  if (create ? !scanCode?.trim() : !reason || reason.trim().length < 3) reject();
  return { db, userId, companyId, action, username, orderId, scanId, scanCode, reason, scope, order, dispatch, create };
}
async function lookupScanBale(
  db: PoolClient,
  companyId: number,
  { create, orderId, scanCode, scanId, scope }: Awaited<ReturnType<typeof loadScanDispatch>>
) {
  const found = create
    ? await db.query(
        `
select c.bale_id,c.bale_reference,c.article_code,c.bale_name as product_name,c.weight as weight_kg
from customer_order_bales c join factory_bales b on b.id=c.bale_id and b.company_id=$1
where c.order_id=$2 and lower($3) in (lower(trim(c.bale_reference)),lower(trim(b.reference_number)),lower(trim(b.bale_code)))
limit 2 for update of b,c`,
        [companyId, orderId, scanCode?.trim()]
      )
    : await db.query(
        `
select bale_id,bale_reference,article_code,product_name,weight_kg,scanned_at from factory_loading_dispatch_scans
where company_id=$1 and order_id=$2 and dispatch_id=$3 and id=$4 and removed_at is null for update`,
        [...scope, scanId]
      );
  if (found.rowCount !== 1) reject();
  const bale = found.rows[0];
  if (
    create &&
    (
      await db.query(
        "select 1 from factory_loading_dispatch_scans where company_id=$1 and order_id=$2 and bale_id=$3 and removed_at is null",
        [companyId, orderId, bale.bale_id]
      )
    ).rowCount
  )
    reject();
  return bale;
}
export async function scanPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof scanSchemas,
  input: Json
) {
  const scanDispatchState = await loadScanDispatch(db, userId, companyId, action, input);
  const { username, scanId, reason, scope, order, dispatch, create } = scanDispatchState;
  const bale = await lookupScanBale(db, companyId, scanDispatchState);
  async function apply() {
    const result = create
      ? await db.query(
          `insert into factory_loading_dispatch_scans
(company_id,order_id,dispatch_id,bale_id,bale_reference,article_code,product_name,weight_kg,scanned_by_user_id,scanned_by_username)
values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning id`,
          [
            ...scope,
            bale.bale_id,
            bale.bale_reference,
            bale.article_code,
            bale.product_name,
            bale.weight_kg,
            userId,
            username,
          ]
        )
      : await db.query(
          `update factory_loading_dispatch_scans set removed_at=now(),removed_by_user_id=$5,removal_reason=$6
where company_id=$1 and order_id=$2 and dispatch_id=$3 and id=$4 and removed_at is null returning id`,
          [...scope, scanId, userId, reason?.trim()]
        );
    if (result.rowCount !== 1) reject();
    const saved = String(result.rows[0].id);
    await db.query(
      `insert into factory_loading_dispatch_events(company_id,order_id,dispatch_id,event_type,actor_user_id,actor_username,event_data)
values($1,$2,$3,$4,$5,$6,$7::jsonb)`,
      [
        ...scope,
        create ? "BALE_SCANNED" : "BALE_SCAN_REMOVED",
        userId,
        username,
        JSON.stringify({
          scanId: saved,
          baleId: bale.bale_id,
          baleReference: bale.bale_reference,
          reason: reason?.trim(),
        }),
      ]
    );
    return "scan-" + action + "-" + companyId + "-" + saved;
  }
  return {
    summary: {
      trip: dispatch.rows[0].dispatch_number,
      reference: bale.bale_reference,
      article: bale.article_code,
      weight: bale.weight_kg,
    },
    revision: JSON.stringify([order.rows[0], bale]),
    apply,
  };
}
