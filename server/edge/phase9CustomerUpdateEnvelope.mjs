/**
 * Full offline mode (Phase C2): typed, immutable evidence for a customer edited
 * offline on a PC (PUT /api/customers/:id).
 *
 * Only the fields the person changed travel, each with the value the PC had
 * before the edit (`before`) and the value it set (`after`). The cloud applies
 * the edit unless one of those fields was also changed in the cloud since the
 * PC copied it (owner decision 2026-11-20: such an edit is held, the cloud's
 * version kept until an Admin or Developer approves or rejects it).
 *
 * The customer may be a cloud one (its cloud id) or one created on this PC (its
 * local id, translated by server/edge/phase9PcRecordMap.mjs). Openings, the
 * linked ledger and the code are not editable offline.
 */
import { PHASE9_PC_RECORD_ID_BASE } from "./phase9CustomerCreateEnvelope.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REF = 2147483647;

export const PHASE9_CUSTOMER_UPDATE_KIND = "customer.update.v1";
/** Held when a field the PC changed was also changed in the cloud; approving lets the PC's value win. */
export const PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT = "PHASE9_CUSTOMER_EDIT_CLASH";

const FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "businessDate", "changes", "companyId", "customerId", "requestId"].sort()
);

const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const textOrNull = (max) => (value) => value === null || text(value, max);
const terms = (value) => value === null || (Number.isSafeInteger(value) && value >= 1 && value <= 3650);

/** The customer fields a PC may edit offline, and what each may hold. */
export const PHASE9_CUSTOMER_EDIT_FIELDS = Object.freeze({
  legalName: (value) => text(value, 500),
  phone: textOrNull(100),
  active: (value) => typeof value === "boolean",
  statementNote: textOrNull(2000),
  paymentTermsDays: terms,
});

export class Phase9CustomerUpdateRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9CustomerUpdateRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function refuse() {
  throw new Phase9CustomerUpdateRefusal("PHASE9_CUSTOMER_UPDATE_EVIDENCE_INVALID");
}

function validChanges(changes) {
  if (!plainObject(changes)) return false;
  const fields = Object.keys(changes);
  if (fields.length < 1) return false;
  return fields.every((field) => {
    const valid = Object.hasOwn(PHASE9_CUSTOMER_EDIT_FIELDS, field) ? PHASE9_CUSTOMER_EDIT_FIELDS[field] : null;
    const change = changes[field];
    return (
      valid !== null &&
      keys(change, ["after", "before"]) &&
      valid(change.before) &&
      valid(change.after) &&
      change.before !== change.after
    );
  });
}

/** The canonical evidence of a customer edited on a PC, or Phase9CustomerUpdateRefusal. */
export function phase9CustomerUpdateEnvelope(evidence) {
  if (
    !keys(evidence, FIELDS) ||
    !ref(evidence.companyId) ||
    !ref(evidence.customerId) ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    !validDay(evidence.businessDate) ||
    !validChanges(evidence.changes)
  ) {
    refuse();
  }
  const fields = Object.keys(evidence.changes).sort();
  return {
    kind: PHASE9_CUSTOMER_UPDATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    businessDate: evidence.businessDate,
    customerId: evidence.customerId,
    changes: Object.fromEntries(
      fields.map((field) => [field, { before: evidence.changes[field].before, after: evidence.changes[field].after }])
    ),
  };
}

/** True when the id is one a PC gave a customer it created (translated before apply). */
export const isPhase9PcCustomerId = (id) => Number.isSafeInteger(id) && id >= PHASE9_PC_RECORD_ID_BASE;
