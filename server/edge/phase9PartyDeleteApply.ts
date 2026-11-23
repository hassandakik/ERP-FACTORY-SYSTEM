/**
 * Full offline mode (Phase D3): cloud apply handlers for `customer.delete.v1`
 * and `supplier.delete.v1`, a customer or supplier removed offline on a PC.
 *
 * The record is removed (soft delete, with its audit row, through the live
 * service: deleteCustomerTx / deleteSupplierTx) only while it and its posted
 * activity are what the PC saw (the same SHA-256,
 * server/edge/phase9PartySnapshot.ts); otherwise the delete is held
 * (PHASE9_CUSTOMER_DELETE_CHANGED / PHASE9_SUPPLIER_DELETE_CHANGED) for an
 * Admin or Developer to approve or reject. A record already removed in the
 * cloud is left as it is; one the cloud does not have is held.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { deleteCustomerTx } from "../routes/customers/customerService";
import { deleteSupplierTx } from "../routes/suppliers/supplierService";
import { Phase9EventConflict } from "./phase9CloudEventStore.mjs";
import {
  PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT,
  PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT,
  type Phase9CustomerDeletePayload,
  type Phase9SupplierDeletePayload,
} from "./phase9PartyDeleteEnvelope.mjs";
import { phase9PartySnapshotTx, type PartyKind } from "./phase9PartySnapshot";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[] };

interface PartyDeleteEvent<P> {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: P;
  payloadSha256: string;
}
export type Phase9CustomerDeleteEvent = PartyDeleteEvent<Phase9CustomerDeletePayload>;
export type Phase9SupplierDeleteEvent = PartyDeleteEvent<Phase9SupplierDeletePayload>;

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);
const txOf = (client: Queryable) => drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;
const today = () => new Date().toISOString().slice(0, 10);

async function actorRole(client: Queryable, event: PartyDeleteEvent<unknown>): Promise<string> {
  const access = await client.query(
    `SELECT u.active, r.role, r.pos_view_only FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  const row = access.rows[0];
  if (!row || row.active !== true) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId });
  }
  if (row.pos_view_only === true || NOT_PERMITTED_ROLES.has(String(row.role))) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
      actorUserId: event.actorUserId,
      role: String(row.role),
    });
  }
  return String(row.role);
}

const authorize = async (client: Queryable, event: PartyDeleteEvent<unknown>) => {
  await actorRole(client, event);
};

async function removeParty(
  client: Queryable,
  event: PartyDeleteEvent<{ actorUsername: string; beforeSha256: string }>,
  context: Context,
  kind: PartyKind,
  id: number,
  changedCode: string
): Promise<Result> {
  const role = await actorRole(client, event);
  const tx = txOf(client);
  const table = kind === "customer" ? schema.customers : companyScopedSuppliers;
  const [existing] = await tx
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.companyId, event.companyId)))
    .limit(1);
  if (!existing) throw new Phase9EventConflict(`PHASE9_${kind.toUpperCase()}_DELETE_MISSING`, { id });
  if (existing.deletedAt) return { outcome: "already-present", cloudRef: id, businessDate: today() };
  const current = await phase9PartySnapshotTx(tx, kind, event.companyId, id);
  if (current !== event.payload.beforeSha256 && !context.overrideConflicts.includes(changedCode)) {
    throw new Phase9EventConflict(changedCode, { id, pcSaw: event.payload.beforeSha256, cloudHas: current });
  }
  const actor = { userId: event.actorUserId, username: event.payload.actorUsername, role };
  try {
    if (kind === "customer") await deleteCustomerTx(tx, existing as schema.Customer, actor);
    else await deleteSupplierTx(tx, existing as Parameters<typeof deleteSupplierTx>[1], actor);
  } catch (error) {
    const sqlState = (error as { code?: unknown } | null)?.code;
    if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
    throw new Phase9EventConflict(`PHASE9_${kind.toUpperCase()}_DELETE_REFUSED`, { message: getErrorMessage(error) });
  }
  return { outcome: "cloud-applied", cloudRef: id, businessDate: today() };
}

async function removed(client: Queryable, table: "customers" | "suppliers", companyId: number, id: number) {
  const found =
    table === "customers"
      ? await client.query("SELECT 1 FROM customers WHERE id = $1 AND company_id = $2 AND deleted_at IS NOT NULL", [
          id,
          companyId,
        ])
      : await client.query("SELECT 1 FROM suppliers WHERE id = $1 AND company_id = $2 AND deleted_at IS NOT NULL", [
          id,
          companyId,
        ]);
  return found.rows.length === 1;
}

export const phase9CustomerDeleteApplyHandler = Object.freeze({
  authorize,
  apply: (client: Queryable, event: Phase9CustomerDeleteEvent, context: Context = { overrideConflicts: [] }) =>
    removeParty(client, event, context, "customer", event.payload.customerId, PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT),
  verify: (client: Queryable, event: Phase9CustomerDeleteEvent, result: Result) =>
    removed(client, "customers", event.companyId, result.cloudRef),
});

export const phase9SupplierDeleteApplyHandler = Object.freeze({
  authorize,
  apply: (client: Queryable, event: Phase9SupplierDeleteEvent, context: Context = { overrideConflicts: [] }) =>
    removeParty(client, event, context, "supplier", event.payload.supplierId, PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT),
  verify: (client: Queryable, event: Phase9SupplierDeleteEvent, result: Result) =>
    removed(client, "suppliers", event.companyId, result.cloudRef),
});
