/**
 * Full offline mode (Phase C3): typed, immutable evidence for suppliers created
 * (POST /api/suppliers) and edited (PATCH /api/suppliers/:id) offline on a PC.
 *
 * A supplier created on a PC has a local id (at or above
 * PHASE9_PC_RECORD_ID_BASE); the cloud creates its own through the live
 * route's service and records which cloud supplier the local id became
 * (server/edge/phase9PcRecordMap.mjs). As for customers (owner decision
 * 2026-11-20), one that looks like an existing supplier is held for an Admin or
 * Developer, who creates it as new or approves it as the existing one.
 *
 * An edit carries only the changed fields, each with the PC's value before and
 * after; a field the cloud changed meanwhile is held. The opening, the code and
 * the stock group are not editable offline.
 */
import { PHASE9_PC_RECORD_ID_BASE } from "./phase9CustomerCreateEnvelope.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,2})?$/;
const MAX_REF = 2147483647;

export const PHASE9_SUPPLIER_CREATE_KIND = "supplier.create.v1";
export const PHASE9_SUPPLIER_UPDATE_KIND = "supplier.update.v1";
/** Held when the cloud already has a supplier with the same name or phone. */
export const PHASE9_SUPPLIER_DUPLICATE_CONFLICT = "PHASE9_SUPPLIER_POSSIBLE_DUPLICATE";
/** Held when a field the PC changed was also changed in the cloud; approving lets the PC's value win. */
export const PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT = "PHASE9_SUPPLIER_EDIT_CLASH";

const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const textOrNull = (max) => (value) => value === null || text(value, max);

/** The supplier fields a PC may edit offline, and what each may hold. */
export const PHASE9_SUPPLIER_EDIT_FIELDS = Object.freeze({
  legalName: (value) => text(value, 500),
  email: textOrNull(255),
  phone: textOrNull(100),
  address: textOrNull(1000),
  taxId: textOrNull(100),
  paymentTerms: textOrNull(255),
  active: (value) => typeof value === "boolean",
});

const CREATE_FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "businessDate", "companyId", "localSupplierId", "requestId", "supplier"].sort()
);
const SUPPLIER_FIELDS = Object.freeze(
  ["active", "address", "code", "email", "legalName", "openingBalance", "paymentTerms", "phone", "taxId"].sort()
);
const UPDATE_FIELDS = Object.freeze(
  ["actorUserId", "actorUsername", "businessDate", "changes", "companyId", "requestId", "supplierId"].sort()
);

export class Phase9SupplierRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9SupplierRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const localRef = (value) => ref(value) && value >= PHASE9_PC_RECORD_ID_BASE;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function validActor(evidence) {
  return (
    ref(evidence.companyId) &&
    text(evidence.actorUserId, 255) &&
    text(evidence.actorUsername, 255) &&
    typeof evidence.requestId === "string" &&
    UUID.test(evidence.requestId) &&
    validDay(evidence.businessDate)
  );
}

/** The canonical evidence of a supplier created on a PC, or Phase9SupplierRefusal. */
export function phase9SupplierCreateEnvelope(evidence) {
  const s = evidence?.supplier;
  const f = PHASE9_SUPPLIER_EDIT_FIELDS;
  if (
    !keys(evidence, CREATE_FIELDS) ||
    !validActor(evidence) ||
    !localRef(evidence.localSupplierId) ||
    !keys(s, SUPPLIER_FIELDS) ||
    !f.legalName(s.legalName) ||
    !textOrNull(50)(s.code) ||
    !f.email(s.email) ||
    !f.phone(s.phone) ||
    !f.address(s.address) ||
    !f.taxId(s.taxId) ||
    !f.paymentTerms(s.paymentTerms) ||
    !f.active(s.active) ||
    typeof s.openingBalance !== "string" ||
    !MONEY.test(s.openingBalance)
  ) {
    throw new Phase9SupplierRefusal("PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_SUPPLIER_CREATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    businessDate: evidence.businessDate,
    localSupplierId: evidence.localSupplierId,
    supplier: Object.fromEntries(SUPPLIER_FIELDS.map((field) => [field, s[field]])),
  };
}

function validChanges(changes) {
  if (!plainObject(changes) || Object.keys(changes).length < 1) return false;
  return Object.keys(changes).every((field) => {
    const valid = Object.hasOwn(PHASE9_SUPPLIER_EDIT_FIELDS, field) ? PHASE9_SUPPLIER_EDIT_FIELDS[field] : null;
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

/** The canonical evidence of a supplier edited on a PC, or Phase9SupplierRefusal. */
export function phase9SupplierUpdateEnvelope(evidence) {
  if (
    !keys(evidence, UPDATE_FIELDS) ||
    !validActor(evidence) ||
    !ref(evidence.supplierId) ||
    !validChanges(evidence.changes)
  ) {
    throw new Phase9SupplierRefusal("PHASE9_SUPPLIER_UPDATE_EVIDENCE_INVALID");
  }
  return {
    kind: PHASE9_SUPPLIER_UPDATE_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    businessDate: evidence.businessDate,
    supplierId: evidence.supplierId,
    changes: Object.fromEntries(
      Object.keys(evidence.changes)
        .sort()
        .map((field) => [field, { before: evidence.changes[field].before, after: evidence.changes[field].after }])
    ),
  };
}
