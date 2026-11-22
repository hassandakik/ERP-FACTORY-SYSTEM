/**
 * Full offline mode (Phase D4b): cloud apply handler for
 * `credit-note.edit.v1`, a Credit or Debit Note edited offline on a PC.
 *
 * The note is found by its cloud id, or (made on the same PC) through that PC's
 * receipt for its create. The edit applies only while the cloud note is still
 * what the PC saw (the same SHA-256, server/edge/phase9PaymentSnapshot.ts);
 * otherwise it is held as PHASE9_CREDIT_NOTE_CHANGED for an Admin or Developer
 * to approve (the PC's edit wins) or reject. It then runs the live route's code
 * (updateCreditNoteTx) on the receipt's transaction. A removed note, a closed
 * period or any other refusal of that code can only be rejected.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { updateCreditNoteTx } from "../services/inventory/creditNoteUpdate";
import { Phase9EventConflict } from "./phase9CloudEventStore.mjs";
import {
  PHASE9_CREDIT_NOTE_CHANGED_CONFLICT,
  PHASE9_CREDIT_NOTE_CREATE_KIND,
  type Phase9CreditNoteEditPayload,
  type Phase9CreditNoteVoucherRef,
} from "./phase9CreditNoteEnvelope.mjs";
import { phase9VoucherSnapshotTx } from "./phase9PaymentSnapshot";
import { throwIfClosedPeriod } from "./phase9ClosedPeriod";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[]; readonly siteId: string };

export interface Phase9CreditNoteEditEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9CreditNoteEditPayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const NOTE_TYPES = ["Credit Note", "Debit Note"];
const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);

/** CURRENT cloud access: the edit route is non-POS. */
async function authorize(client: Queryable, event: Phase9CreditNoteEditEvent): Promise<void> {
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
}

/** The cloud voucher id: through the create's receipt (note made on this PC) or the shared id. */
async function cloudVoucherId(
  client: Queryable,
  siteId: string,
  companyId: number,
  ref: Phase9CreditNoteVoucherRef
): Promise<number> {
  if (ref.origin === "cloud") return ref.voucherId;
  const created = await client.query(
    `SELECT cloud_ref FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND stream = 'payments' AND operation_kind = $2 AND local_ref = $3
        AND company_id = $4 AND outcome <> 'rejected-conflict'`,
    [siteId, PHASE9_CREDIT_NOTE_CREATE_KIND, ref.localVoucherId, companyId]
  );
  if (created.rows.length !== 1) throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_MISSING", { voucher: ref });
  return Number(created.rows[0].cloud_ref);
}

async function noteRow(client: Queryable, companyId: number, voucherId: number) {
  const found = await client.query(
    `SELECT voucher_date::text AS "voucherDate", deleted_at AS "deletedAt"
       FROM vouchers WHERE id = $1 AND company_id = $2 AND voucher_type IN ('Credit Note', 'Debit Note')`,
    [voucherId, companyId]
  );
  return found.rows[0] as { voucherDate: string; deletedAt: Date | null } | undefined;
}

/** A refusal by the note code needs a decision; a database failure is retried by the next run. */
function refusal(error: unknown): never {
  if (error instanceof Phase9EventConflict) throw error;
  throwIfClosedPeriod(error);
  const sqlState = (error as { code?: unknown } | null)?.code;
  if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
  if (!(error instanceof Error)) throw error;
  throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_EDIT_REFUSED", { message: getErrorMessage(error) });
}

async function apply(client: Queryable, event: Phase9CreditNoteEditEvent, context: Context): Promise<Result> {
  const p = event.payload;
  const voucherId = await cloudVoucherId(client, context.siteId, event.companyId, p.voucherRef);
  const tx = drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;
  const current = await phase9VoucherSnapshotTx(tx, event.companyId, voucherId, NOTE_TYPES);
  const row = await noteRow(client, event.companyId, voucherId);
  if (current === null || !row || row.deletedAt !== null) {
    throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_MISSING", { voucher: p.voucherRef, voucherId });
  }
  if (current !== p.beforeSha256 && !context.overrideConflicts.includes(PHASE9_CREDIT_NOTE_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_CREDIT_NOTE_CHANGED_CONFLICT, {
      voucherId,
      pcSaw: p.beforeSha256,
      cloudHas: current,
    });
  }
  const e = p.edit;
  // The route's body as entered: an absent date or currency means unchanged.
  const input = {
    ...e,
    voucherDate: e.voucherDate ?? undefined,
    currency: e.currency ?? undefined,
    exchangeRate: e.exchangeRate ?? undefined,
  };
  try {
    await updateCreditNoteTx(tx, event.companyId, voucherId, input, {
      userId: event.actorUserId,
      username: p.actorUsername,
    });
  } catch (error) {
    refusal(error);
  }
  return { outcome: "cloud-applied", cloudRef: voucherId, businessDate: e.voucherDate ?? row.voucherDate };
}

/** Read back: the note is live, of its type, on the edit's date. */
async function verify(client: Queryable, event: Phase9CreditNoteEditEvent, result: Result): Promise<boolean> {
  const row = await noteRow(client, event.companyId, result.cloudRef);
  const date = event.payload.edit.voucherDate;
  return !!row && row.deletedAt === null && (date === null || row.voucherDate === date);
}

export const phase9CreditNoteEditApplyHandler = Object.freeze({ authorize, apply, verify });
