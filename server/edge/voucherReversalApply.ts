/**
 * Full offline mode (Phase D2): cloud apply handler for `voucher.reversal.v1`,
 * a posted voucher reversed offline on a PC.
 *
 * The original is found by its cloud id, or (made on the same PC) through that
 * PC's receipt for its create. The reversal posts only while the original is
 * still what the PC saw (the same SHA-256); otherwise it is held as
 * PHASE9_REVERSAL_CHANGED for an Admin or Developer, since it would mirror
 * lines the PC never saw. It then runs the live route's code (reverseVoucherTx
 * or reverseVoucherExactlyTx through the central posting engine) on the
 * receipt's transaction. The reversal is Admin/Owner only, as live. A voucher
 * already reversed, an intercompany or trip-owned voucher, a closed period or
 * any other refusal of the correction policy can only be rejected.
 */
import { companyBusinessDate } from "../services/accounting/companyBusinessDate";
import { businessToday } from "../lib/dateUtils";
import type { PoolClient } from "pg";
import { getErrorMessage } from "../lib/httpHandlers";
import { createDatabasePostingDependencies } from "../services/accounting/database-posting-dependencies/databasePostingDependencies";
import { createDatabaseVoucherReversalLoader } from "../services/accounting/databaseVoucherReversalLoader";
import { reverseVoucherTx } from "../services/accounting/voucherCorrection";
import { assertExactReversalAllowedTx, reverseVoucherExactlyTx } from "../services/accounting/voucherReversal";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import { PHASE9_PAYMENT_KIND } from "./paymentEnvelope.mjs";
import { PHASE9_JOURNAL_KIND } from "./journalEnvelope.mjs";
import { PHASE9_PURCHASE_VOUCHER_KIND, PHASE9_SALES_VOUCHER_KIND } from "./accountingVoucherEnvelope.mjs";
import {
  PHASE9_REVERSAL_CHANGED_CONFLICT,
  type Phase9ReversalVoucherRef,
  type Phase9VoucherReversalPayload,
} from "./voucherReversalEnvelope.mjs";
import { phase9AnyVoucherSnapshotTx } from "./paymentSnapshot";
import { isPrivilegedRole } from "../lib/privilegedRoles";
import { clientTransaction } from "../lib/clientTransaction";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[]; readonly siteId: string };

export interface Phase9VoucherReversalEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9VoucherReversalPayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const postingDependencies = createDatabasePostingDependencies();
const reversalLoader = createDatabaseVoucherReversalLoader();
/** The PC entries that create a voucher, whose receipt names the cloud voucher of a local id. */
const VOUCHER_CREATE_KINDS = [
  PHASE9_PAYMENT_KIND,
  PHASE9_JOURNAL_KIND,
  PHASE9_SALES_VOUCHER_KIND,
  PHASE9_PURCHASE_VOUCHER_KIND,
];
const txOf = (client: Queryable) => clientTransaction(client as PoolClient);

/** CURRENT cloud access: the reversal routes are Admin/Owner. */
async function authorize(client: Queryable, event: Phase9VoucherReversalEvent): Promise<void> {
  const access = await client.query(
    `SELECT u.active, r.role FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  const row = access.rows[0];
  if (!row || row.active !== true) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId });
  }
  // requireRole lets a Developer through as well.
  if (!isPrivilegedRole(String(row.role))) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
      actorUserId: event.actorUserId,
      role: String(row.role),
    });
  }
}

async function cloudVoucherId(
  client: Queryable,
  siteId: string,
  companyId: number,
  ref: Phase9ReversalVoucherRef
): Promise<number> {
  if (ref.origin === "cloud") return ref.voucherId;
  const created = await client.query(
    `SELECT cloud_ref FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND operation_kind = ANY($2::text[]) AND local_ref = $3
        AND company_id = $4 AND outcome <> 'rejected-conflict'`,
    [siteId, VOUCHER_CREATE_KINDS, ref.localVoucherId, companyId]
  );
  if (created.rows.length !== 1) throw new Phase9EventConflict("PHASE9_REVERSAL_ORIGINAL_MISSING", { voucher: ref });
  return Number(created.rows[0].cloud_ref);
}

/** A refusal by the correction policy or posting engine needs a decision; a database failure is retried. */
function refusal(error: unknown): never {
  if (error instanceof Phase9EventConflict) throw error;
  const sqlState = (error as { code?: unknown } | null)?.code;
  if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
  if (!(error instanceof Error)) throw error;
  throw new Phase9EventConflict("PHASE9_REVERSAL_REFUSED", {
    code: typeof sqlState === "string" ? sqlState : null,
    message: getErrorMessage(error),
  });
}

async function apply(client: Queryable, event: Phase9VoucherReversalEvent, context: Context): Promise<Result> {
  const p = event.payload;
  const originalId = await cloudVoucherId(client, context.siteId, event.companyId, p.voucherRef);
  const tx = txOf(client);
  const current = await phase9AnyVoucherSnapshotTx(tx, event.companyId, originalId);
  if (current === null) {
    throw new Phase9EventConflict("PHASE9_REVERSAL_ORIGINAL_MISSING", { voucher: p.voucherRef, voucherId: originalId });
  }
  if (current !== p.beforeSha256 && !context.overrideConflicts.includes(PHASE9_REVERSAL_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_REVERSAL_CHANGED_CONFLICT, {
      voucherId: originalId,
      pcSaw: p.beforeSha256,
      cloudHas: current,
    });
  }
  const actor = { userId: event.actorUserId, username: p.actorUsername };
  const date = p.reversal.reversalDate;
  let reversalId: number;
  try {
    if (p.mode === "reverse") {
      const reversed = await reverseVoucherTx(
        tx,
        {
          voucherId: originalId,
          companyId: event.companyId,
          reversalDate: date,
          reason: p.reversal.reason ?? "",
          actor,
        },
        postingDependencies
      );
      reversalId = reversed.reversal.id;
    } else {
      await assertExactReversalAllowedTx(tx, event.companyId, originalId);
      const reversed = await reverseVoucherExactlyTx(
        tx,
        {
          companyId: event.companyId,
          originalVoucherId: originalId,
          reversalVoucherNumber: `REV-${originalId}`,
          reversalDate: date ?? (await companyBusinessDate(event.companyId, tx)),
          description: p.reversal.description,
          actor,
        },
        reversalLoader,
        postingDependencies
      );
      reversalId = Number((reversed.voucher as { id: number }).id);
    }
  } catch (error) {
    refusal(error);
  }
  return {
    outcome: "cloud-applied",
    cloudRef: reversalId,
    businessDate: date ?? businessToday(),
  };
}

/** Read back: the reversal voucher exists, live, in this company. */
async function verify(client: Queryable, event: Phase9VoucherReversalEvent, result: Result): Promise<boolean> {
  const found = await client.query("SELECT 1 FROM vouchers WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL", [
    result.cloudRef,
    event.companyId,
  ]);
  return found.rows.length === 1;
}

export const phase9VoucherReversalApplyHandler = Object.freeze({ authorize, apply, verify });
