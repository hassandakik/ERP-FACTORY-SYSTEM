/**
 * Full offline mode (Phase D2): typed, immutable evidence for a posted voucher
 * reversed offline on a PC: POST /api/vouchers/:id/reverse ("reverse", with a
 * reason) or POST /api/vouchers/:id/exact-reversal ("exact").
 *
 * A reversal is append-only: it posts a mirror voucher and never changes the
 * original. The evidence names the original (its cloud id, or the local id of
 * its create on this PC), the SHA-256 of the original as the PC saw it, and the
 * PC's own id for the reversal it posted (localVoucherId). The cloud posts the
 * reversal only while its original is still what the PC saw; otherwise it is
 * held (PHASE9_REVERSAL_CHANGED) for an Admin or Developer, since the reversal
 * would mirror lines the PC never saw.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const MAX_REF = 2147483647;

export const PHASE9_VOUCHER_REVERSAL_KIND = "voucher.reversal.v1";
export const PHASE9_REVERSAL_CHANGED_CONFLICT = "PHASE9_REVERSAL_CHANGED";

const FIELDS = Object.freeze(
  [
    "actorUserId",
    "actorUsername",
    "beforeSha256",
    "companyId",
    "localVoucherId",
    "mode",
    "reversal",
    "requestId",
    "voucherRef",
  ].sort()
);
const REVERSAL_FIELDS = Object.freeze(["description", "reason", "reversalDate"].sort());

export class Phase9VoucherReversalRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9VoucherReversalRefusal";
  }
}

const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

function refuse() {
  throw new Phase9VoucherReversalRefusal("PHASE9_VOUCHER_REVERSAL_EVIDENCE_INVALID");
}

function voucherRef(named) {
  if (keys(named, ["localVoucherId", "origin"]) && named.origin === "lan" && ref(named.localVoucherId)) {
    return { origin: "lan", localVoucherId: named.localVoucherId };
  }
  if (keys(named, ["origin", "voucherId"]) && named.origin === "cloud" && ref(named.voucherId)) {
    return { origin: "cloud", voucherId: named.voucherId };
  }
  return refuse();
}

/** The canonical evidence of a voucher reversed on a PC, or Phase9VoucherReversalRefusal. */
export function phase9VoucherReversalEnvelope(evidence) {
  const r = evidence?.reversal;
  if (
    !keys(evidence, FIELDS) ||
    !ref(evidence.companyId) ||
    !ref(evidence.localVoucherId) ||
    !text(evidence.actorUserId, 255) ||
    !text(evidence.actorUsername, 255) ||
    typeof evidence.requestId !== "string" ||
    !UUID.test(evidence.requestId) ||
    typeof evidence.beforeSha256 !== "string" ||
    !SHA256.test(evidence.beforeSha256) ||
    (evidence.mode !== "reverse" && evidence.mode !== "exact") ||
    !keys(r, REVERSAL_FIELDS) ||
    (r.reversalDate !== null && !validDay(r.reversalDate)) ||
    // "reverse" needs a reason (the live route refuses without one); "exact" takes none.
    (evidence.mode === "reverse" ? !text(r.reason, 2000) : r.reason !== null) ||
    (r.description !== null && !text(r.description, 2000))
  ) {
    refuse();
  }
  return {
    kind: PHASE9_VOUCHER_REVERSAL_KIND,
    requestId: evidence.requestId,
    companyId: evidence.companyId,
    actorUserId: evidence.actorUserId,
    actorUsername: evidence.actorUsername,
    localVoucherId: evidence.localVoucherId,
    voucherRef: voucherRef(evidence.voucherRef),
    beforeSha256: evidence.beforeSha256,
    mode: evidence.mode,
    reversal: { reversalDate: r.reversalDate, reason: r.reason, description: r.description },
  };
}
