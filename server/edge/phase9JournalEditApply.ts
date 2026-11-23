/**
 * Full offline mode (Phase D1): cloud apply handler for
 * `voucher.journal-edit.v1`, a posted Journal edited offline on a PC.
 *
 * The voucher is found by its cloud id, or (made on the same PC) through that
 * PC's receipt for its create. The edit applies only while the cloud voucher is
 * still what the PC saw (the same SHA-256, server/edge/phase9PaymentSnapshot.ts);
 * otherwise it is held as PHASE9_JOURNAL_CHANGED for an Admin or Developer to
 * approve (the PC's edit wins) or reject. It then runs the live route's code
 * (updateActiveJournalTx) on the receipt's transaction. Never applied: a
 * journal with an intercompany counterpart (PHASE9_JOURNAL_INTERCOMPANY), a
 * removed or optional one, a closed period, or any other refusal of the
 * posting code; those can only be rejected.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { buildManualJournalPostingRequest } from "../services/accounting/manualJournalPosting";
import { updateActiveJournalTx } from "../routes/vouchers/updateActiveJournalTx";
import { findIntercompanyCounterpart } from "../routes/vouchers/intercompanyCounterpartRescale";
import { Phase9EventConflict } from "./phase9CloudEventStore.mjs";
import {
  PHASE9_JOURNAL_CHANGED_CONFLICT,
  PHASE9_JOURNAL_KIND,
  type Phase9JournalEditPayload,
  type Phase9JournalVoucherRef,
} from "./phase9JournalEnvelope.mjs";
import { phase9VoucherSnapshotTx } from "./phase9PaymentSnapshot";
import { throwIfClosedPeriod } from "./phase9ClosedPeriod";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[]; readonly siteId: string };

export interface Phase9JournalEditEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9JournalEditPayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);
const txOf = (client: Queryable) => drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;

/** CURRENT cloud access: the edit route is non-POS. */
async function authorize(client: Queryable, event: Phase9JournalEditEvent): Promise<void> {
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
}

/** The cloud voucher id: through the create's receipt (journal made on this PC) or the shared id. */
async function cloudVoucherId(
  client: Queryable,
  siteId: string,
  companyId: number,
  ref: Phase9JournalVoucherRef
): Promise<number> {
  if (ref.origin === "cloud") return ref.voucherId;
  const created = await client.query(
    `SELECT cloud_ref FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND stream = 'payments' AND operation_kind = $2 AND local_ref = $3
        AND company_id = $4 AND outcome <> 'rejected-conflict'`,
    [siteId, PHASE9_JOURNAL_KIND, ref.localVoucherId, companyId]
  );
  if (created.rows.length !== 1) throw new Phase9EventConflict("PHASE9_JOURNAL_MISSING", { voucher: ref });
  return Number(created.rows[0].cloud_ref);
}

async function voucherRow(client: Queryable, companyId: number, voucherId: number) {
  const found = await client.query(
    `SELECT id, voucher_number AS "voucherNumber", voucher_type AS "voucherType",
            voucher_date::text AS "voucherDate", optional, deleted_at AS "deletedAt"
       FROM vouchers WHERE id = $1 AND company_id = $2`,
    [voucherId, companyId]
  );
  return found.rows[0] as
    | {
        id: number;
        voucherNumber: string;
        voucherType: string;
        voucherDate: string;
        optional: boolean;
        deletedAt: Date | null;
      }
    | undefined;
}

/** A refusal by the posting code needs a decision; a database failure is retried by the next run. */
function refusal(error: unknown): never {
  if (error instanceof Phase9EventConflict) throw error;
  throwIfClosedPeriod(error);
  const sqlState = (error as { code?: unknown } | null)?.code;
  if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
  if (!(error instanceof Error)) throw error;
  throw new Phase9EventConflict("PHASE9_JOURNAL_EDIT_REFUSED", { message: getErrorMessage(error) });
}

async function apply(client: Queryable, event: Phase9JournalEditEvent, context: Context): Promise<Result> {
  const p = event.payload;
  const voucherId = await cloudVoucherId(client, context.siteId, event.companyId, p.voucherRef);
  const tx = txOf(client);
  const current = await phase9VoucherSnapshotTx(tx, event.companyId, voucherId, ["Journal"]);
  const row = await voucherRow(client, event.companyId, voucherId);
  if (current === null || !row || row.deletedAt !== null || row.optional) {
    throw new Phase9EventConflict("PHASE9_JOURNAL_MISSING", { voucher: p.voucherRef, voucherId });
  }
  if (await findIntercompanyCounterpart(voucherId, event.companyId)) {
    throw new Phase9EventConflict("PHASE9_JOURNAL_INTERCOMPANY", { voucherId });
  }
  if (current !== p.beforeSha256 && !context.overrideConflicts.includes(PHASE9_JOURNAL_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_JOURNAL_CHANGED_CONFLICT, {
      voucherId,
      pcSaw: p.beforeSha256,
      cloudHas: current,
    });
  }
  const j = p.journal;
  try {
    const built = buildManualJournalPostingRequest({
      companyId: event.companyId,
      voucherNumber: row.voucherNumber,
      voucherDate: j.voucherDate,
      entries: j.entries,
      notes: j.notes,
      currency: j.currency,
      exchangeRate: j.exchangeRate,
      effectiveDate: j.effectiveDate,
      clientRequestId: `phase9-journal-edit-${event.operationId}`,
      actor: { userId: event.actorUserId, username: p.actorUsername, reason: "Manual journal update (offline)" },
    });
    await updateActiveJournalTx(tx, {
      companyId: event.companyId,
      voucherId,
      built,
      counterpart: null,
      actor: { userId: event.actorUserId, username: p.actorUsername },
    });
  } catch (error) {
    refusal(error);
  }
  return { outcome: "cloud-applied", cloudRef: voucherId, businessDate: j.voucherDate };
}

async function verify(client: Queryable, event: Phase9JournalEditEvent, result: Result): Promise<boolean> {
  const row = await voucherRow(client, event.companyId, result.cloudRef);
  return (
    !!row &&
    row.deletedAt === null &&
    row.voucherType === "Journal" &&
    row.optional === false &&
    row.voucherDate === event.payload.journal.voucherDate
  );
}

export const phase9JournalEditApplyHandler = Object.freeze({ authorize, apply, verify });
