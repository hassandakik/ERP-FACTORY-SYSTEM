/**
 * Full offline mode (Phase C2): cloud apply handler for `customer.update.v1`,
 * a customer edited offline on a PC.
 *
 * The edit carries each changed field's value before and after the PC's edit.
 * A field the cloud still holds at the PC's `before` value takes the PC's
 * value. A field the cloud changed meanwhile to something else is a clash:
 * owner decision 2026-11-20, the edit is held (PHASE9_CUSTOMER_EDIT_CLASH) and
 * the cloud's version kept until an Admin or Developer approves it (the PC's
 * values win) or rejects it. Fields already at the PC's value are left alone.
 * The change goes through the live route's service (updateCustomerTx), with its
 * history rules and audit row, on the same transaction as the receipt.
 */
import type { PoolClient } from "pg";
import { getErrorMessage } from "../lib/httpHandlers";
import { updateCustomerTx, type CustomerPatch } from "../routes/customers/customerService";
import { CustomerRouteError } from "../services/customers/customerErrors";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import {
  PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT,
  type Phase9CustomerEditField,
  type Phase9CustomerEditValue,
  type Phase9CustomerUpdatePayload,
} from "./customerUpdateEnvelope.mjs";
import { clientTransaction } from "../lib/clientTransaction";
import { defined } from "@shared/defined";

type Queryable = Pick<PoolClient, "query">;

export interface Phase9CustomerUpdateEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9CustomerUpdatePayload;
  payloadSha256: string;
}

export interface Phase9CustomerUpdateResult {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

type Context = { readonly overrideConflicts: readonly string[] };

// As for a customer created offline: the replay cannot repeat a Create Only
// user's verified-create check, and the others may not edit customers.
const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);
const COLUMNS: Readonly<Record<Phase9CustomerEditField, string>> = Object.freeze({
  legalName: "legal_name",
  phone: "phone",
  active: "active",
  statementNote: "statement_note",
  paymentTermsDays: "payment_terms_days",
});

async function actorRole(client: Queryable, event: Phase9CustomerUpdateEvent): Promise<string> {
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
  if (row.pos_view_only === true || NOT_PERMITTED_ROLES.has(String(row.role))) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
      actorUserId: event.actorUserId,
      role: String(row.role),
    });
  }
  return String(row.role);
}

async function authorize(client: Queryable, event: Phase9CustomerUpdateEvent): Promise<void> {
  await actorRole(client, event);
}

/** A cloud column as the offline evidence carries it (blank text is null). */
function cloudValue(field: Phase9CustomerEditField, value: unknown): Phase9CustomerEditValue {
  if (field === "phone" || field === "statementNote") {
    return typeof value === "string" && value.trim() ? value : null;
  }
  if (field === "paymentTermsDays") return value == null ? null : Number(value);
  if (field === "active") return value === true;
  return typeof value === "string" ? value : String(value ?? "");
}

const fieldsOf = (event: Phase9CustomerUpdateEvent) => Object.keys(event.payload.changes) as Phase9CustomerEditField[];

async function currentRow(client: Queryable, event: Phase9CustomerUpdateEvent, lock: boolean) {
  const found = lock
    ? await client.query(
        `SELECT id, legal_name, phone, active, statement_note, payment_terms_days FROM customers
          WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL FOR UPDATE`,
        [event.payload.customerId, event.companyId]
      )
    : await client.query(
        `SELECT id, legal_name, phone, active, statement_note, payment_terms_days FROM customers
          WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
        [event.payload.customerId, event.companyId]
      );
  return found.rows[0] as Record<string, unknown> | undefined;
}

async function apply(
  client: Queryable,
  event: Phase9CustomerUpdateEvent,
  context: Context = { overrideConflicts: [] }
): Promise<Phase9CustomerUpdateResult> {
  const p = event.payload;
  const role = await actorRole(client, event);
  const row = await currentRow(client, event, true);
  if (!row) throw new Phase9EventConflict("PHASE9_CUSTOMER_EDIT_TARGET_GONE", { customerId: p.customerId });

  const clashes = [];
  const patch: Record<string, Phase9CustomerEditValue> = {};
  for (const field of fieldsOf(event)) {
    const { before, after } = defined(p.changes[field], `change for ${field}`);
    const cloud = cloudValue(field, row[COLUMNS[field]]);
    if (cloud === after) continue;
    if (cloud !== before) clashes.push({ field, before, pc: after, cloud });
    patch[field] = after;
  }
  if (clashes.length && !context.overrideConflicts.includes(PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT, { customerId: p.customerId, clashes });
  }
  if (!Object.keys(patch).length) {
    return { outcome: "already-present", cloudRef: p.customerId, businessDate: p.businessDate };
  }

  const tx = clientTransaction(client as PoolClient);
  try {
    await updateCustomerTx(tx, p.customerId, event.companyId, patch as CustomerPatch, {
      userId: event.actorUserId,
      username: p.actorUsername,
      role,
    });
  } catch (error) {
    // A refusal by the customer service needs a decision; anything else is retried.
    if (error instanceof CustomerRouteError) {
      throw new Phase9EventConflict("PHASE9_CUSTOMER_EDIT_REFUSED", { message: getErrorMessage(error) });
    }
    throw error;
  }
  return { outcome: "cloud-applied", cloudRef: p.customerId, businessDate: p.businessDate };
}

/** Read back: every field the PC changed now holds the PC's value. */
async function verify(
  client: Queryable,
  event: Phase9CustomerUpdateEvent,
  result: Phase9CustomerUpdateResult
): Promise<boolean> {
  if (result.cloudRef !== event.payload.customerId) return false;
  const row = await currentRow(client, event, false);
  return (
    !!row &&
    fieldsOf(event).every(
      (field) =>
        cloudValue(field, row[COLUMNS[field]]) === defined(event.payload.changes[field], `change for ${field}`).after
    )
  );
}

export const phase9CustomerUpdateApplyHandler = Object.freeze({ authorize, apply, verify });
