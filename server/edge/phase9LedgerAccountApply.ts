/**
 * Full offline mode (Phase C4): cloud apply handler for
 * `ledger_account.create.v1`, a ledger account created offline on a PC.
 *
 * Owner decision 2026-11-21: every such account is held
 * (PHASE9_LEDGER_ACCOUNT_REVIEW), with the existing accounts of the same name
 * or code listed, until an Admin or Developer approves it. Approving creates it
 * through the live route's service (createLedgerAccountTx: the same name,
 * reserved-code, opening and sub-type rules) on the receipt's transaction, or
 * files the PC's account as an existing one of the same type (`mergeInto`,
 * refused while the PC's account carries an opening balance). Either way the
 * PC's local id is mapped, so the entries naming it (which wait meanwhile) post.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { ZodError } from "zod";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import {
  createLedgerAccountTx,
  LedgerAccountCreateRefusal,
  parseLedgerAccountInput,
} from "../routes/ledger/ledgerAccountCreate";
import { ledgerParentErrorResponse } from "../routes/ledger/ledgerParentErrorResponse";
import { Phase9ApplyRefusal, Phase9EventConflict } from "./phase9CloudEventStore.mjs";
import {
  PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT,
  type Phase9LedgerAccountCreatePayload,
} from "./phase9LedgerAccountEnvelope.mjs";
import {
  PHASE9_PC_RECORD_TYPES,
  readPhase9PcRecordMapping,
  recordPhase9PcRecordMapping,
} from "./phase9PcRecordMap.mjs";

type Queryable = Pick<PoolClient, "query">;

export interface Phase9LedgerAccountEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9LedgerAccountCreatePayload;
  payloadSha256: string;
}

export interface Phase9LedgerAccountResult {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

type Context = {
  readonly overrideConflicts: readonly string[];
  readonly siteId?: string;
  readonly pcRecordSite?: string;
  readonly mergeInto?: number;
};

const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);

async function authorize(client: Queryable, event: Phase9LedgerAccountEvent): Promise<void> {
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

/** Existing accounts of this company with the same name (ignoring case and spaces) or code. */
async function lookalikes(client: Queryable, event: Phase9LedgerAccountEvent) {
  const found = await client.query(
    `SELECT id, code, name, account_type FROM ledger_accounts
      WHERE company_id = $1 AND deleted_at IS NULL
        AND (lower(btrim(name)) = lower(btrim($2)) OR code = $3)
      ORDER BY id LIMIT 5`,
    [event.companyId, event.payload.account.name, event.payload.account.code]
  );
  return found.rows.map((row) => ({
    ledgerAccountId: Number(row.id),
    code: String(row.code),
    name: String(row.name),
    accountType: String(row.account_type),
  }));
}

async function apply(
  client: Queryable,
  event: Phase9LedgerAccountEvent,
  context: Context = { overrideConflicts: [] }
): Promise<Phase9LedgerAccountResult> {
  const p = event.payload;
  const site = context.pcRecordSite ?? context.siteId;
  if (!site) throw new Phase9ApplyRefusal("PHASE9_PC_RECORD_SITE_MISSING");
  const type = PHASE9_PC_RECORD_TYPES.ledger;
  const mapped = await readPhase9PcRecordMapping(client, site, event.companyId, type, p.localLedgerAccountId);
  if (mapped !== null) return { outcome: "already-present", cloudRef: mapped, businessDate: p.businessDate };

  await client.query("SELECT pg_advisory_xact_lock(hashtext('phase9-ledger-account-create'), $1)", [event.companyId]);
  if (!context.overrideConflicts.includes(PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT, {
      account: p.account,
      candidates: await lookalikes(client, event),
    });
  }
  const mapping = { siteId: site, companyId: event.companyId, operationId: event.operationId, recordType: type };

  if (context.mergeInto !== undefined) {
    const target = await client.query(
      "SELECT id, account_type FROM ledger_accounts WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL",
      [context.mergeInto, event.companyId]
    );
    if (!target.rows.length) {
      throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_MERGE_TARGET_MISSING", { mergeInto: context.mergeInto });
    }
    if (String(target.rows[0].account_type) !== p.account.accountType) {
      throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_MERGE_TYPE_MISMATCH", {
        mergeInto: context.mergeInto,
        accountType: p.account.accountType,
        existingType: String(target.rows[0].account_type),
      });
    }
    // An opening balance the PC recorded would silently disappear in a merge.
    if (Number(p.account.openingBalance) !== 0) {
      throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_MERGE_OPENING_BALANCE", {
        mergeInto: context.mergeInto,
        openingBalance: p.account.openingBalance,
      });
    }
    await recordPhase9PcRecordMapping(client, {
      ...mapping,
      localId: p.localLedgerAccountId,
      cloudId: context.mergeInto,
    });
    return { outcome: "already-present", cloudRef: context.mergeInto, businessDate: p.businessDate };
  }

  const a = p.account;
  let createdId: number;
  try {
    const parsed = parseLedgerAccountInput({
      companyId: event.companyId,
      name: a.name,
      code: a.code,
      accountType: a.accountType,
      subType: a.subType,
      parentId: a.parentId,
      openingBalance: a.openingBalance,
      ...(a.openingBalanceSide ? { openingBalanceSide: a.openingBalanceSide } : {}),
    });
    const tx = drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;
    const created = await createLedgerAccountTx(
      tx,
      parsed,
      { userId: event.actorUserId, username: p.actorUsername },
      { takenCode: "generate" }
    );
    createdId = created.id;
  } catch (error) {
    // A refusal by the account rules (a name already used, a reserved code, a
    // bad parent) needs another decision (e.g. approve as the existing
    // account); anything else is retried.
    if (error instanceof LedgerAccountCreateRefusal || error instanceof ZodError || ledgerParentErrorResponse(error)) {
      throw new Phase9EventConflict("PHASE9_LEDGER_ACCOUNT_CREATE_REFUSED", { message: getErrorMessage(error) });
    }
    throw error;
  }
  await recordPhase9PcRecordMapping(client, { ...mapping, localId: p.localLedgerAccountId, cloudId: createdId });
  return { outcome: "cloud-applied", cloudRef: createdId, businessDate: p.businessDate };
}

async function verify(
  client: Queryable,
  event: Phase9LedgerAccountEvent,
  result: Phase9LedgerAccountResult
): Promise<boolean> {
  const row = await client.query(
    `SELECT l.name FROM factory_edge_pc_record_map m
       JOIN ledger_accounts l ON l.id = m.cloud_id
      WHERE m.record_type = 'ledger_account' AND m.local_id = $1 AND m.cloud_id = $2
        AND m.company_id = $3 AND l.company_id = $3`,
    [event.payload.localLedgerAccountId, result.cloudRef, event.companyId]
  );
  if (row.rows.length < 1) return false;
  return result.outcome !== "cloud-applied" || String(row.rows[0].name) === event.payload.account.name;
}

export const phase9LedgerAccountApplyHandler = Object.freeze({ authorize, apply, verify });
