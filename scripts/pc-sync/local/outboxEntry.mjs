// Full offline mode: what every step of the outbox needs to know about an entry.

import { createHash } from "node:crypto";

/**
 * The device id the cloud sees for one person in one company on this PC. The
 * cloud binds a device id to the first user and company it serves, so each
 * pair gets its own, derived from the PC's id (stable across retries and
 * decisions, nothing to store).
 */
export function deliveryDeviceId(pcDeviceId, userId, companyId) {
  return uuidFromHash(`${pcDeviceId}|${userId}|${companyId}`);
}

/**
 * The key the cloud files this PC's own customers and ledgers under, one per
 * company: the same for everyone who uses this PC, so an entry one person
 * makes can name a customer another person created here (the PC's local ids
 * are shared by all its users).
 */
export function pcRecordKey(pcDeviceId, companyId) {
  return uuidFromHash(`pc-record-map|${pcDeviceId}|${companyId}`);
}

function uuidFromHash(text) {
  const h = createHash("sha256").update(text).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** What the cloud receives for an entry: the person's input, or the finished envelope of an edit or delete. */
export function entryBody(op) {
  return op.envelope ? { envelope: op.envelope } : { input: op.input };
}

export async function mark(local, id, status, { code = null, overridable = false, receipt = null, detail = null } = {}) {
  await local.query(
    `UPDATE pc_local.outbox
        SET status = $2, code = $3, overridable = $4, receipt = $5::jsonb, detail = $6::jsonb, updated_at = now()
      WHERE id = $1`,
    [
      id,
      status,
      code,
      overridable,
      receipt == null ? null : JSON.stringify(receipt),
      detail == null ? null : JSON.stringify(detail),
    ]
  );
}
