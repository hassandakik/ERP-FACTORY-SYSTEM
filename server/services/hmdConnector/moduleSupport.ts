import { pinnedDbClient } from "../../lib/pinnedDbClient";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { canonical, type Actor, type Json } from "hmd-system-connector/security";
import type { PoolClient, QueryResultRow } from "pg";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit/auditService";

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function exact(value: string, scale = 2) {
  const d = new Decimal(value);
  if (!d.isFinite() || d.decimalPlaces() > scale) throw Error("Unsupported precision");
  return d.toFixed(scale);
}
export async function one<T extends QueryResultRow>(db: PoolClient, sql: string, args: unknown[]) {
  const { rows } = await db.query<T>(sql, args);
  if (rows.length !== 1 || !rows[0]) throw Error("Expected one scoped record");
  return rows[0];
}
export function scoped<T extends object>(companyId: number, fields: T, state: unknown = fields) {
  return { companyId, revision: digest([companyId, state]), ...fields };
}
export function admin(types: string[]) {
  return async (context: unknown, actor: Actor, c: number) => {
    const db = context as PoolClient;
    if (process.env.NODE_ENV !== "test" || pinnedDbClient() !== db) return false;
    const result = await db.query(
      `select 1 from users u join user_company_roles r on u.id=r.user_id join companies c on c.id=r.company_id
 where u.id=$1 and c.id=$2 and c.active and u.active and c.company_type=any($3::text[])
 and r.role in ('Admin','Developer') and r.pos_view_only is not true and r.assigned_location_id is null
 and not exists (select from user_locations where user_id=u.id and company_id=c.id) for share`,
      [actor.employeeId, c, types]
    );
    return result.rowCount === 1;
  };
}
export const factoryAdmin = admin(["factory", "factory_v2"]),
  erpAdmin = admin(["erp"]),
  propertiesAdmin = admin(["properties"]);
type Access = ReturnType<typeof admin>;
export function lookup<K extends string, R>(
  key: K,
  authorize: Access,
  load: (db: PoolClient, c: number, r: R) => Promise<object>
) {
  return {
    key,
    reviewId: "module-" + key + "-v1",
    authorize,
    async read(ctx: unknown, _actor: Actor, c: number, r: Json) {
      return (await load(ctx as PoolClient, c, r as R)) as Json;
    },
  };
}
type Change = { effect: { revision: string; sourceKey: string }; table: string; save: () => Promise<number> };
type Plan = { companyId: number; operation: string; request: Json; effect: Json };
export function mutation<K extends string, R>(
  key: K,
  authorize: Access,
  prepare: (db: PoolClient, c: number, r: R, actor: Actor) => Promise<Change | null>
) {
  async function checked(ctx: unknown, actor: Actor, c: number, r: Json) {
    const db = ctx as PoolClient;
    if (!(await authorize(ctx, actor, c))) return null;
    const change = await prepare(db, c, r as R, actor);
    if (!change) return null;
    const { revision, sourceKey } = change.effect;
    const expected = (r as { expectedRevision?: string }).expectedRevision;
    if (expected !== undefined && expected !== revision) return null;
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [sourceKey]);
    const hit = await db.query(
      "select 1 from audit_log where company_id=$1 and table_name=$2 and record_identifier=$3 limit 1",
      [c, change.table, sourceKey]
    );
    return hit.rowCount ? null : change;
  }
  return {
    key,
    reviewId: "module-" + key + "-v1",
    authorize,
    async plan(ctx: unknown, actor: Actor, c: number, r: Json) {
      const change = await checked(ctx, actor, c, r);
      return change
        ? { status: "ready" as const, effect: change.effect as Json }
        : { status: "blocked" as const, code: "invalid_state" as const };
    },
    async applyTx(ctx: unknown, actor: Actor, c: number, plan: Plan) {
      if (c !== plan.companyId || key !== plan.operation || !(await authorize(ctx, actor, c)))
        throw Error("Module scope changed");
      const change = await checked(ctx, actor, c, plan.request);
      if (!change || canonical(plan.effect) !== canonical(change.effect as Json)) throw Error("Module plan changed");
      const recordId = await change.save();
      const { sourceKey, revision } = change.effect;
      await writeAuditEvent(
        {
          companyId: c,
          userId: actor.employeeId,
          username: "hmd-connector",
          action: mutationAction(key),
          tableName: change.table,
          recordId,
          recordIdentifier: sourceKey,
          changes: {
            operation: { new: key },
            reason: { new: (plan.request as { reason?: string }).reason ?? null },
            sourceRevision: { new: revision },
            approvedEffect: { new: digest(plan.effect) },
          },
        },
        connectorTransaction(ctx as PoolClient)
      );
      return { receiptId: "module-" + digest(sourceKey), effect: plan.effect };
    },
  };
}

function mutationAction(key: string) {
  return key.endsWith("_retire") || key === "permission_revoke"
    ? "delete"
    : key === "rental_reverse"
      ? "reverse"
      : [
            "bale_batch_create",
            "proforma_create",
            "payroll_draft",
            "guarantee_receive",
            "trip_invoice",
            "bonus_pay",
            "pressing_confirm",
            "invoice_generate",
            "retail_sale_post",
            "erp_pos_post",
            "retail_return",
            "rental_receive",
          ].includes(key)
        ? "create"
        : "update";
}
