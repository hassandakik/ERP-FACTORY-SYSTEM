/**
 * Full offline mode (Phase D5): cloud apply handler for
 * `ledger_account.update.v1`, a ledger account edited offline on a PC.
 *
 * Owner decision 2026-11-21 (accounts a PC creates are always reviewed),
 * applied to edits too: every such edit is held
 * (PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW) with the PC's before and after values and
 * the cloud's current ones, until an Admin or Developer approves (the PC's
 * values are applied) or rejects it. Approving runs the live route's service
 * (updateLedgerAccountTx: lock, code/active and system-account rules judged
 * against the editor's CURRENT role, history rules, linked customer, audit) on
 * the receipt's transaction. A refusal of that service can only be rejected.
 */
import type { PoolClient } from "pg";
import { ZodError } from "zod";
import { getErrorMessage } from "../lib/httpHandlers";
import { toMoney } from "../lib/money";
import { accountHistoryErrorResponse } from "../services/accounting/account/accountHistoryPolicy";
import { ledgerParentErrorResponse } from "../routes/ledger/ledgerParentErrorResponse";
import { LedgerAccountUpdateRefusal, updateLedgerAccountTx } from "../routes/ledger/ledgerAccountUpdate";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import {
  PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT,
  type Phase9LedgerAccountUpdatePayload,
} from "./ledgerAccountEnvelope.mjs";
import { clientTransaction } from "../lib/clientTransaction";
import { defined } from "@shared/defined";

type Queryable = Pick<PoolClient, "query">;
type Context = { readonly overrideConflicts: readonly string[] };

export interface Phase9LedgerAccountEditEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9LedgerAccountUpdatePayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);

async function currentRole(client: Queryable, event: Phase9LedgerAccountEditEvent) {
  const access = await client.query(
    `SELECT u.active, r.role, r.pos_view_only FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  return access.rows[0] as { active: boolean; role: string; pos_view_only: boolean } | undefined;
}

/** CURRENT cloud access: the edit route is non-POS. */
async function authorize(client: Queryable, event: Phase9LedgerAccountEditEvent): Promise<void> {
  const row = await currentRole(client, event);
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

const CLOUD_COLUMNS = `name, code, account_type AS "accountType", sub_type AS "subType", parent_id AS "parentId",
  opening_balance::text AS "openingBalance", opening_balance_side AS "openingBalanceSide", active`;

async function accountNow(client: Queryable, companyId: number, accountId: number) {
  const found = await client.query(
    `SELECT ${CLOUD_COLUMNS} FROM ledger_accounts WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
    [accountId, companyId]
  );
  return found.rows[0] as Record<string, unknown> | undefined;
}

async function apply(client: Queryable, event: Phase9LedgerAccountEditEvent, context: Context): Promise<Result> {
  const p = event.payload;
  const now = await accountNow(client, event.companyId, p.ledgerAccountId);
  if (!now) throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_MISSING", { ledgerAccountId: p.ledgerAccountId });
  const fields = Object.keys(p.changes) as Array<keyof typeof p.changes>;
  if (!context.overrideConflicts.includes(PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT, {
      ledgerAccountId: p.ledgerAccountId,
      changes: p.changes,
      cloudNow: Object.fromEntries(fields.map((field) => [field, now[field] ?? null])),
    });
  }
  const input = Object.fromEntries(
    fields.map((field) => [field, defined(p.changes[field], `change for ${String(field)}`).after])
  );
  const tx = clientTransaction(client as PoolClient);
  try {
    await updateLedgerAccountTx(tx, {
      companyId: event.companyId,
      accountId: p.ledgerAccountId,
      input,
      role: (await currentRole(client, event))?.role ?? null,
      actor: { userId: event.actorUserId, username: p.actorUsername },
    });
  } catch (error) {
    if (
      error instanceof LedgerAccountUpdateRefusal ||
      error instanceof ZodError ||
      accountHistoryErrorResponse(error) ||
      ledgerParentErrorResponse(error)
    ) {
      throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_EDIT_REFUSED", { message: getErrorMessage(error) });
    }
    throw error;
  }
  return { outcome: "cloud-applied", cloudRef: p.ledgerAccountId, businessDate: p.businessDate };
}

/** Read back: every changed field now holds the PC's value. */
async function verify(client: Queryable, event: Phase9LedgerAccountEditEvent, result: Result): Promise<boolean> {
  const now = await accountNow(client, event.companyId, result.cloudRef);
  if (!now) return false;
  return Object.entries(event.payload.changes).every(([field, entry]) => {
    const change = defined(entry, `change for ${field}`);
    const value = now[field];
    if (field === "openingBalance") return toMoney(String(value ?? "0")).eq(String(change.after));
    if (field === "subType") return (value ? String(value) : null) === change.after;
    return (value ?? null) === change.after;
  });
}

export const phase9LedgerAccountEditApplyHandler = Object.freeze({ authorize, apply, verify });
