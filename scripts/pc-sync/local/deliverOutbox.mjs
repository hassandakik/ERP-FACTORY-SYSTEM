// Full offline mode: sending the outstanding entries to the cloud, oldest
// first, each under the cloud account of the person who made it.
//
// A PC used by one person holds one cloud session. An office main PC also
// holds the sessions of the people who signed in on it (peopleSessions.mjs);
// the entries of someone whose session ran out wait until they sign in again.

import { PcSyncAgentError } from "./syncAgent.mjs";
import { sendEntryBytes } from "./deliverFiles.mjs";
import { readLocalState } from "./localStore.mjs";
import { deliveryDeviceId, entryBody, mark, pcRecordKey } from "./outboxEntry.mjs";

const REFUSED = new Set([400, 403, 422]);

/** One person's cloud session, and the company it is in now. */
class Courier {
  constructor(cloud) {
    this.cloud = cloud;
    this.company = null;
  }

  /** False when the person may no longer open that company. */
  async enter(companyId) {
    if (companyId === this.company) return true;
    const switched = await this.cloud.post("/api/auth/set-company", { companyId });
    if (switched.status === 401) throw new PcSyncAgentError("PC_SYNC_LOGIN_EXPIRED", { status: 401 });
    if (switched.status !== 200) return false;
    this.company = companyId;
    return true;
  }
}

/** Sends one entry and records the answer; returns the field of the report to count it in, or "waiting". */
async function deliverOne(local, courier, state, op) {
  const refuse = async (code) => {
    await mark(local, op.id, "refused", { code });
    return "refused";
  };
  if (!(await courier.enter(op.company_id))) return refuse("PC_SYNC_COMPANY_NOT_ALLOWED");
  const deviceId = deliveryDeviceId(state.device_id, op.user_id, op.company_id);
  const fileProblem = await sendEntryBytes(local, courier.cloud, deviceId, op);
  if (fileProblem) return refuse(fileProblem);
  const res = await courier.cloud.post("/api/offline/pc-sync/operations", {
    deviceId,
    pcKey: pcRecordKey(state.device_id, op.company_id),
    operationId: op.operation_id,
    kind: op.kind,
    localRef: op.local_ref,
    capturedAt: new Date(op.captured_at).toISOString(),
    ...entryBody(op),
  });
  const code = res.body?.code ?? null;
  if (res.status === 200) {
    await mark(local, op.id, "applied", { receipt: res.body });
    return "applied";
  }
  if (res.status === 409) {
    await mark(local, op.id, "conflict", {
      code,
      overridable: res.body?.overridable === true,
      detail: res.body?.detail ?? null,
    });
    return "conflicts";
  }
  if (res.status === 202) {
    await mark(local, op.id, "waiting", { code });
    return "waiting";
  }
  if (REFUSED.has(res.status)) return refuse(code);
  if (res.status === 401) throw new PcSyncAgentError("PC_SYNC_LOGIN_EXPIRED", { status: 401 });
  throw new PcSyncAgentError(code || "PC_SYNC_DELIVERY_FAILED", { status: res.status });
}

/**
 * Delivers the outstanding entries, oldest first. An entry that waits for an
 * earlier one is tried again next time; any answer that means the cloud cannot
 * take entries now (signed out, switched off, server error) stops the run.
 *
 * `people` maps the other people signed in on this PC to their cloud clients;
 * `onExpired(userId)` hears of one whose session the cloud no longer accepts.
 */
export async function deliverOutbox(
  local,
  cloud,
  { maxOperations = 200, people = new Map(), onExpired = async () => undefined } = {}
) {
  const state = await readLocalState(local);
  const result = { applied: 0, conflicts: 0, refused: 0, waiting: false };
  if (!state.cloud_user_id) return result;
  const couriers = new Map([...people].map(([userId, client]) => [userId, new Courier(client)]));
  couriers.set(state.cloud_user_id, new Courier(cloud));
  const { rows } = await local.query(
    `SELECT id, operation_id, kind, input, envelope, local_ref, captured_at, company_id, user_id
       FROM pc_local.outbox
      WHERE status IN ('pending', 'waiting') AND user_id = ANY($1::text[])
      ORDER BY id LIMIT $2`,
    [[...couriers.keys()], maxOperations]
  );
  for (const op of rows) {
    const courier = couriers.get(op.user_id);
    if (!courier) continue;
    let outcome;
    try {
      outcome = await deliverOne(local, courier, state, op);
    } catch (error) {
      if (error?.code !== "PC_SYNC_LOGIN_EXPIRED" || op.user_id === state.cloud_user_id) throw error;
      couriers.delete(op.user_id);
      await onExpired(op.user_id);
      continue;
    }
    // It names a record the cloud does not have yet (held, or of someone who is
    // signed out). Later entries that need it wait too; the others go ahead.
    if (outcome === "waiting") result.waiting = true;
    else result[outcome] += 1;
  }
  return result;
}
