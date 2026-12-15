/**
 * Full offline mode (Phase D1b, owner decision 2026-11-21): cloud apply handler
 * for `voucher.purchase-edit.v1`, a container Purchase voucher edited offline
 * on a PC.
 *
 * The edit applies only while the cloud voucher and its purchase order are what
 * the PC saw (the same SHA-256, server/edge/purchaseSnapshot.ts);
 * otherwise it is held as PHASE9_PURCHASE_CHANGED for an Admin or Developer to
 * approve (the PC's edit wins) or reject. The live route's role rule holds:
 * Admin, Owner and Developer edit any purchase voucher, a Manager only one
 * dated the day the edit was made. It then runs the live route's code
 * (updatePurchaseVoucherTx: order lines and total, container totals, goods
 * lines, goods in transit, audit) on the receipt's transaction. A removed
 * voucher, a closed period or any other refusal can only be rejected.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { updatePurchaseVoucherTx } from "../services/accounting/purchaseVoucherEdit";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import { PHASE9_PURCHASE_CHANGED_CONFLICT, type Phase9PurchaseEditPayload } from "./purchaseEditEnvelope.mjs";
import { phase9PurchaseSnapshotTx } from "./purchaseSnapshot";
import { throwIfClosedPeriod } from "./closedPeriod";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[] };

export interface Phase9PurchaseEditEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9PurchaseEditPayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const EDITING_ROLES = new Set(["Admin", "Owner", "Developer", "Manager"]);
const txOf = (client: Queryable) => drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;

async function actorRole(client: Queryable, event: Phase9PurchaseEditEvent): Promise<string> {
  const access = await client.query(
    `SELECT u.active, r.role, r.pos_view_only
       FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  const row = access.rows[0];
  if (!row || row.active !== true) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId });
  }
  const role = String(row.role);
  if (row.pos_view_only === true || !EDITING_ROLES.has(role)) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", { actorUserId: event.actorUserId, role });
  }
  return role;
}

const authorize = async (client: Queryable, event: Phase9PurchaseEditEvent) => {
  await actorRole(client, event);
};

/** A refusal by the posting code needs a decision; a database failure is retried by the next run. */
function refusal(error: unknown): never {
  if (error instanceof Phase9EventConflict) throw error;
  throwIfClosedPeriod(error);
  const sqlState = (error as { code?: unknown } | null)?.code;
  if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
  if (!(error instanceof Error)) throw error;
  throw new Phase9EventConflict("PHASE9_PURCHASE_EDIT_REFUSED", { message: getErrorMessage(error) });
}

async function currentVoucher(tx: DbTransaction, companyId: number, voucherId: number) {
  const [row] = await tx
    .select()
    .from(schema.vouchers)
    .where(and(eq(schema.vouchers.id, voucherId), eq(schema.vouchers.companyId, companyId)))
    .limit(1);
  return row;
}

async function apply(
  client: Queryable,
  event: Phase9PurchaseEditEvent,
  context: Context = { overrideConflicts: [] }
): Promise<Result> {
  const p = event.payload;
  const role = await actorRole(client, event);
  const tx = txOf(client);
  const current = await phase9PurchaseSnapshotTx(tx, event.companyId, p.voucherId);
  const voucher = await currentVoucher(tx, event.companyId, p.voucherId);
  if (current === null || !voucher || voucher.deletedAt) {
    throw new Phase9EventConflict("PHASE9_PURCHASE_MISSING", { voucherId: p.voucherId });
  }
  // The live route: a Manager edits only a voucher dated the day of the edit.
  if (hasRolePermission(role, "company.manager") && String(voucher.voucherDate).slice(0, 10) !== p.editedOn) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
      actorUserId: event.actorUserId,
      role,
      reason: "Managers can only edit today's vouchers",
    });
  }
  if (current !== p.beforeSha256 && !context.overrideConflicts.includes(PHASE9_PURCHASE_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_PURCHASE_CHANGED_CONFLICT, {
      voucherId: p.voucherId,
      pcSaw: p.beforeSha256,
      cloudHas: current,
    });
  }
  try {
    await updatePurchaseVoucherTx(tx, {
      voucherId: p.voucherId,
      existingVoucher: voucher,
      voucherDate: p.purchase.voucherDate ?? undefined,
      description: p.purchase.description ?? undefined,
      items: p.purchase.items,
      actor: { userId: event.actorUserId, username: p.actorUsername },
    });
  } catch (error) {
    refusal(error);
  }
  return {
    outcome: "cloud-applied",
    cloudRef: p.voucherId,
    businessDate: p.purchase.voucherDate ?? String(voucher.voucherDate).slice(0, 10),
  };
}

/** Read back: the order now holds exactly the PC's lines. */
async function verify(client: Queryable, event: Phase9PurchaseEditEvent, result: Result): Promise<boolean> {
  const found = await client.query(
    `SELECT l.item_name, l.quantity::numeric AS quantity, l.rate::numeric AS rate
       FROM purchase_orders o JOIN po_line_items l ON l.po_id = o.id
       JOIN vouchers v ON v.id = o.voucher_id
      WHERE o.voucher_id = $1 AND v.company_id = $2 AND v.deleted_at IS NULL
      ORDER BY l.id`,
    [result.cloudRef, event.companyId]
  );
  const items = event.payload.purchase.items;
  return (
    found.rows.length === items.length &&
    found.rows.every(
      (row, index) =>
        String(row.item_name) === items[index].itemName &&
        Number(row.quantity) === Number(items[index].quantity) &&
        Number(row.rate) === Number(items[index].rate)
    )
  );
}

export const phase9PurchaseEditApplyHandler = Object.freeze({ authorize, apply, verify });
