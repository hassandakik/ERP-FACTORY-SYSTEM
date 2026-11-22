/**
 * Full offline mode (Phase D3): typed, immutable evidence for a customer
 * (DELETE /api/customers/:id) or supplier (DELETE /api/suppliers/:id) removed
 * offline on a PC. Both are soft deletes.
 *
 * The evidence names the record (its cloud id, or a local id the PC record map
 * translates) and the SHA-256 of the record and its posted activity as the PC
 * saw them (server/edge/phase9PartySnapshot.ts). The cloud removes it only while
 * both are unchanged; otherwise it is held (PHASE9_CUSTOMER_DELETE_CHANGED /
 * PHASE9_SUPPLIER_DELETE_CHANGED) for an Admin or Developer: a record edited or
 * posted to in the cloud meanwhile is not removed silently.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const MAX_REF = 2147483647;

export const PHASE9_CUSTOMER_DELETE_KIND = "customer.delete.v1";
export const PHASE9_SUPPLIER_DELETE_KIND = "supplier.delete.v1";
export const PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT = "PHASE9_CUSTOMER_DELETE_CHANGED";
export const PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT = "PHASE9_SUPPLIER_DELETE_CHANGED";

export class Phase9PartyDeleteRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9PartyDeleteRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const keys = (value, list) =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join(",") === list.join(",");

function partyDeleteEnvelope(kind, idField, evidence) {
  const fields = ["actorUserId", "actorUsername", "beforeSha256", "companyId", idField, "requestId"].sort();
  if (
    !keys(evidence, fields) ||
    !ref(evidence.companyId) ||
    !ref(evidence[idField]) ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    typeof evidence.beforeSha256 !== "string" ||
    !SHA256.test(evidence.beforeSha256)
  ) {
    throw new Phase9PartyDeleteRefusal("PHASE9_PARTY_DELETE_EVIDENCE_INVALID");
  }
  return {
    kind,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    [idField]: evidence[idField],
    beforeSha256: evidence.beforeSha256,
  };
}

/** The canonical evidence of a customer removed on a PC, or Phase9PartyDeleteRefusal. */
export const phase9CustomerDeleteEnvelope = (evidence) =>
  partyDeleteEnvelope(PHASE9_CUSTOMER_DELETE_KIND, "customerId", evidence);

/** The canonical evidence of a supplier removed on a PC, or Phase9PartyDeleteRefusal. */
export const phase9SupplierDeleteEnvelope = (evidence) =>
  partyDeleteEnvelope(PHASE9_SUPPLIER_DELETE_KIND, "supplierId", evidence);
