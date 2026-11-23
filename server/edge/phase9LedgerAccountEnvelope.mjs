/**
 * Full offline mode (Phase C4): typed, immutable evidence for a ledger account
 * created offline on a PC (POST /api/ledger-accounts).
 *
 * Owner decision 2026-11-21: every account a PC creates is held for review
 * (PHASE9_LEDGER_ACCOUNT_REVIEW), so the chart of accounts never changes
 * without an Admin or Developer. Approving creates it through the live
 * route's service, or files the PC's account as an existing one (`mergeInto`);
 * either way the PC's local id is mapped (server/edge/phase9PcRecordMap.mjs)
 * and the entries naming it, which wait meanwhile, then post. A parent made on
 * the PC and foreign-currency openings are not taken offline.
 */
import { PHASE9_PC_RECORD_ID_BASE } from "./phase9CustomerCreateEnvelope.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/;
const MAX_REF = 2147483647;

export const PHASE9_LEDGER_ACCOUNT_CREATE_KIND = "ledger_account.create.v1";
/** Every account a PC creates is held with this code until an Admin or Developer approves it. */
export const PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT = "PHASE9_LEDGER_ACCOUNT_REVIEW";

const FIELDS = Object.freeze(
  ["account", "actorUserId", "actorUsername", "businessDate", "companyId", "localLedgerAccountId", "requestId"].sort()
);
const ACCOUNT_FIELDS = Object.freeze(
  ["accountType", "code", "name", "openingBalance", "openingBalanceSide", "parentId", "subType"].sort()
);

export class Phase9LedgerAccountRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9LedgerAccountRefusal";
  }
}

const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

/** The canonical evidence of a ledger account created on a PC, or Phase9LedgerAccountRefusal. */
export function phase9LedgerAccountCreateEnvelope(evidence) {
  const a = evidence?.account;
  if (
    !keys(evidence, FIELDS) ||
    !ref(evidence.companyId) ||
    !ref(evidence.localLedgerAccountId) ||
    evidence.localLedgerAccountId < PHASE9_PC_RECORD_ID_BASE ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !validDay(evidence.businessDate) ||
    !keys(a, ACCOUNT_FIELDS) ||
    !text(a.name, 500) ||
    !text(a.code, 50) ||
    !text(a.accountType, 100) ||
    (a.subType !== null && !text(a.subType, 100)) ||
    // Only a parent the cloud already has.
    (a.parentId !== null && (!ref(a.parentId) || a.parentId >= PHASE9_PC_RECORD_ID_BASE)) ||
    typeof a.openingBalance !== "string" ||
    !MONEY.test(a.openingBalance) ||
    (a.openingBalanceSide !== null && a.openingBalanceSide !== "Dr" && a.openingBalanceSide !== "Cr")
  ) {
    throw new Phase9LedgerAccountRefusal("PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_LEDGER_ACCOUNT_CREATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    businessDate: evidence.businessDate,
    localLedgerAccountId: evidence.localLedgerAccountId,
    account: Object.fromEntries(ACCOUNT_FIELDS.map((field) => [field, a[field]])),
  };
}

/**
 * Phase D5: a ledger account edited offline on a PC (PUT /api/ledger-accounts/:id).
 * Only the fields that changed travel, each with the value before and after the
 * edit. The account is a cloud one (its id) or one created on this PC (its local
 * id, translated). Like a create, every such edit is held
 * (PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW) with the cloud's current values until an
 * Admin or Developer approves it; approving applies it through the live route's
 * service with the editor's current role.
 */
export const PHASE9_LEDGER_ACCOUNT_UPDATE_KIND = "ledger_account.update.v1";
export const PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT = "PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW";

const UPDATE_FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "businessDate", "changes", "companyId", "ledgerAccountId", "requestId"].sort()
);
/** The fields an offline edit may change, and what each may hold. */
export const PHASE9_LEDGER_ACCOUNT_EDIT_FIELDS = Object.freeze({
  name: (value) => text(value, 500),
  code: (value) => text(value, 50),
  accountType: (value) => text(value, 100),
  subType: (value) => value === null || text(value, 100),
  // Only a parent the cloud already has.
  parentId: (value) => value === null || (ref(value) && value < PHASE9_PC_RECORD_ID_BASE),
  openingBalance: (value) => typeof value === "string" && MONEY.test(value),
  openingBalanceSide: (value) => value === null || value === "Dr" || value === "Cr",
  active: (value) => typeof value === "boolean",
});

/** The canonical evidence of a ledger account edited on a PC, or Phase9LedgerAccountRefusal. */
export function phase9LedgerAccountUpdateEnvelope(evidence) {
  const changes = evidence?.changes;
  const fields = plainObject(changes) ? Object.keys(changes).sort() : [];
  if (
    !keys(evidence, UPDATE_FIELDS) ||
    !ref(evidence.companyId) ||
    !ref(evidence.ledgerAccountId) ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !validDay(evidence.businessDate) ||
    fields.length === 0 ||
    !fields.every((field) => {
      const valid = PHASE9_LEDGER_ACCOUNT_EDIT_FIELDS[field];
      const change = changes[field];
      return (
        Object.hasOwn(PHASE9_LEDGER_ACCOUNT_EDIT_FIELDS, field) &&
        keys(change, ["after", "before"]) &&
        valid(change.before) &&
        valid(change.after) &&
        change.before !== change.after
      );
    })
  ) {
    throw new Phase9LedgerAccountRefusal("PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_LEDGER_ACCOUNT_UPDATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    businessDate: evidence.businessDate,
    ledgerAccountId: evidence.ledgerAccountId,
    changes: Object.fromEntries(
      fields.map((field) => [field, { before: changes[field].before, after: changes[field].after }])
    ),
  };
}
