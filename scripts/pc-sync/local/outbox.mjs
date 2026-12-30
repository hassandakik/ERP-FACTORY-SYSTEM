// Full offline mode (Phase B): delivering the entries made on this PC while offline.
//
// Each entry recorded by the local server (pc_local.outbox) goes to the cloud's
// offline apply path (/api/offline/pc-sync/operations, the browser-sync path
// plus the owner's negative-stock rule: applied and flagged), which applies it
// exactly once as the signed-in user, refuses a changed replay, and reports a
// conflict instead of overwriting cloud data. Only an Admin or Developer can
// approve a conflict. Entries are delivered in the order they were made, each
// under the cloud account of the person who made it (deliverOutbox.mjs).
//
// Once nothing is left to deliver, the PC undoes its own local writes and pulls
// the feed, which brings back the cloud's version of every delivered entry.

import { phase9PcRecordReferences } from "../../../server/edge/pcRecordMap.mjs";
import { dropDeliveredBytes } from "./deliverFiles.mjs";
import { deliverOutbox } from "./deliverOutbox.mjs";
import { deliveryDeviceId, entryBody, mark, pcRecordKey } from "./outboxEntry.mjs";
import { PcSyncAgentError, syncOnce } from "./syncAgent.mjs";
import {
  PC_LOCAL_ENTRY_LOCK,
  countLocalWrites,
  inApplyTransaction,
  readLocalState,
  revertLocalWrites,
} from "./localStore.mjs";

export { deliverOutbox, deliveryDeviceId, pcRecordKey };

const OUTSTANDING = ["capturing", "unconfirmed", "pending", "waiting"];
/** A save still "capturing" after this long was interrupted (no request lasts that long). */
const CAPTURE_STALE_MINUTES = 10;

/** Saves interrupted mid-request become "unconfirmed" for a person to decide. */
export async function markInterruptedCaptures(local) {
  const { rowCount } = await local.query(
    `UPDATE pc_local.outbox SET status = 'unconfirmed', updated_at = now()
      WHERE status = 'capturing' AND updated_at < now() - make_interval(mins => $1)`,
    [CAPTURE_STALE_MINUTES]
  );
  return rowCount ?? 0;
}

export async function outboxSummary(local) {
  const { rows } = await local.query(
    `SELECT status, user_id, count(*)::int AS n FROM pc_local.outbox
      WHERE status <> 'applied' GROUP BY status, user_id ORDER BY status, user_id`
  );
  return rows.map((r) => ({ status: r.status, userId: r.user_id, count: r.n }));
}

/**
 * One full cycle: deliver, then (when nothing is outstanding) undo the PC's own
 * writes and pull the cloud. While entries are outstanding the pull waits, so
 * the cloud's rows never mix with undelivered local ones.
 */
export async function syncCycle(local, cloud, options = {}) {
  await markInterruptedCaptures(local);
  const delivery = await deliverOutbox(local, cloud, options);
  await dropDeliveredBytes(local);
  // No entry may start while we check, undo and pull (the local server takes
  // the same lock, shared, for every entry it records).
  await local.query("SELECT pg_advisory_lock($1)", [PC_LOCAL_ENTRY_LOCK]);
  try {
    const { rows } = await local.query(
      "SELECT count(*)::int AS n FROM pc_local.outbox WHERE status = ANY($1::text[])",
      [OUTSTANDING]
    );
    let reverted = 0;
    if (rows[0].n === 0) reverted = await inApplyTransaction(local, () => revertLocalWrites(local));
    if ((await countLocalWrites(local)) > 0) {
      return { delivery, reverted, pullPaused: true, outstanding: rows[0].n, upToDate: false };
    }
    const report = await syncOnce(local, cloud, options);
    return { delivery, reverted, pullPaused: false, outstanding: 0, ...report };
  } finally {
    await local.query("SELECT pg_advisory_unlock($1)", [PC_LOCAL_ENTRY_LOCK]);
  }
}

/**
 * An entry whose save was interrupted: "send" delivers it like any other (the
 * person confirms they made it), "discard" drops it without contacting the
 * cloud. Anyone at the PC may decide; it is their own unsent entry.
 */
export async function decideUnconfirmed(local, operationId, decision) {
  if (decision !== "send" && decision !== "discard") throw new PcSyncAgentError("PC_SYNC_DECISION_INVALID");
  const { rowCount } = await local.query(
    `UPDATE pc_local.outbox
        SET status = $2, code = $3, updated_at = now(),
            local_ref = COALESCE(local_ref, nextval('pc_local.local_ref_seq')::integer)
      WHERE operation_id = $1::uuid AND status = 'unconfirmed'`,
    [operationId, decision === "send" ? "pending" : "refused", decision === "send" ? null : "DISCARDED"]
  );
  if (rowCount !== 1) throw new PcSyncAgentError("PC_SYNC_ENTRY_NOT_UNCONFIRMED");
}

const CUSTOMER_CREATE_KIND = "customer.create.v1";
const SUPPLIER_CREATE_KIND = "supplier.create.v1";
const LEDGER_ACCOUNT_CREATE_KIND = "ledger_account.create.v1";
/** The creates a held duplicate may be approved as an existing record for, and their duplicate code. */
const MERGEABLE = Object.freeze({
  [CUSTOMER_CREATE_KIND]: "PHASE9_CUSTOMER_POSSIBLE_DUPLICATE",
  [SUPPLIER_CREATE_KIND]: "PHASE9_SUPPLIER_POSSIBLE_DUPLICATE",
  // Every account a PC creates is held for review; it may be approved as an existing one.
  [LEDGER_ACCOUNT_CREATE_KIND]: "PHASE9_LEDGER_ACCOUNT_REVIEW",
});
const DEPENDENT_STATUSES = ["unconfirmed", "pending", "waiting", "conflict"];

const DISCARDED_CODES = Object.freeze({
  [CUSTOMER_CREATE_KIND]: "PC_SYNC_NAMES_DISCARDED_CUSTOMER",
  [SUPPLIER_CREATE_KIND]: "PC_SYNC_NAMES_DISCARDED_SUPPLIER",
  [LEDGER_ACCOUNT_CREATE_KIND]: "PC_SYNC_NAMES_DISCARDED_ACCOUNT",
});

/** The PC records a discarded create would have made: "customer:<id>", "ledger_account:<id>", "supplier:<id>". */
function createdRecords(envelope) {
  if (envelope.kind === SUPPLIER_CREATE_KIND) return new Set([`supplier:${envelope.localSupplierId}`]);
  if (envelope.kind === LEDGER_ACCOUNT_CREATE_KIND) return new Set([`ledger_account:${envelope.localLedgerAccountId}`]);
  const gone = new Set([`customer:${envelope.localCustomerId}`]);
  if (envelope.localLedgerAccountId) gone.add(`ledger_account:${envelope.localLedgerAccountId}`);
  return gone;
}

/** Refuses every later entry naming a record a discarded recorded request made on this PC, and those naming theirs. */
async function refuseNaming(local, discarded) {
  let refused = 0;
  const queue = [discarded];
  while (queue.length) {
    const op = queue.pop();
    const made = new Set(
      (op.envelope?.writes ?? []).filter((w) => w.op === "I" && Number(w.key?.id) >= 1e9).map((w) => Number(w.key.id))
    );
    if (!made.size) continue;
    const { rows } = await local.query(
      "SELECT id, envelope FROM pc_local.outbox WHERE status = ANY($1::text[]) AND id > $2 ORDER BY id",
      [DEPENDENT_STATUSES, op.id]
    );
    for (const row of rows) {
      if (!(row.envelope?.localRefs ?? []).some((id) => made.has(id))) continue;
      await mark(local, row.id, "refused", { code: "PC_SYNC_NAMES_DISCARDED_RECORD" });
      refused += 1;
      queue.push(row);
    }
  }
  return refused;
}

/** Refuses every outstanding entry naming a record of a discarded customer or supplier create. */
async function refuseDependents(local, op) {
  const gone = createdRecords(op.envelope);
  const code = DISCARDED_CODES[op.envelope.kind];
  const { rows } = await local.query(
    "SELECT id, input, envelope FROM pc_local.outbox WHERE status = ANY($1::text[]) AND id <> $2 ORDER BY id",
    [DEPENDENT_STATUSES, op.id]
  );
  let refused = 0;
  for (const row of rows) {
    const named = phase9PcRecordReferences(row.envelope ?? row.input);
    if (![...named].some((key) => gone.has(key))) continue;
    await mark(local, row.id, "refused", { code });
    refused += 1;
  }
  return refused;
}

/**
 * A held entry decided on this PC. "approve" sends it again with the conflict
 * code as the override (the cloud applies it only when the signed-in person is
 * an Admin or Developer); "discard" records it as rejected on the cloud.
 * A customer held as a possible duplicate can instead be approved as the
 * existing cloud customer `mergeInto`: the cloud then files the PC's customer
 * (and its ledger) as that one and creates nothing.
 */
export async function resolveConflict(local, cloud, operationId, decision, { mergeInto = null } = {}) {
  if (decision !== "approve" && decision !== "discard") throw new PcSyncAgentError("PC_SYNC_DECISION_INVALID");
  if (mergeInto !== null && (decision !== "approve" || !Number.isSafeInteger(mergeInto) || mergeInto < 1)) {
    throw new PcSyncAgentError("PC_SYNC_DECISION_INVALID");
  }
  const state = await readLocalState(local);
  const { rows } = await local.query(
    `SELECT id, operation_id, kind, input, envelope, local_ref, captured_at, company_id, code, overridable, user_id
       FROM pc_local.outbox WHERE operation_id = $1::uuid AND status = 'conflict'`,
    [operationId]
  );
  const op = rows[0];
  if (!op) throw new PcSyncAgentError("PC_SYNC_CONFLICT_NOT_FOUND");
  if (decision === "approve" && !op.overridable) throw new PcSyncAgentError("PC_SYNC_CONFLICT_NOT_OVERRIDABLE");
  if (mergeInto !== null && (!Object.hasOwn(MERGEABLE, op.envelope?.kind ?? "") || op.code !== MERGEABLE[op.envelope.kind])) {
    throw new PcSyncAgentError("PC_SYNC_MERGE_NOT_ALLOWED");
  }
  if (decision === "discard" && Object.hasOwn(MERGEABLE, op.envelope?.kind ?? "")) {
    // A customer the cloud never created: the entries that name it (or its
    // ledger) can never apply, so they are refused with it instead of waiting
    // forever and holding up every later entry.
    await mark(local, op.id, "refused", { code: "DISCARDED" });
    return { discarded: true, dependentsRefused: await refuseDependents(local, op) };
  }
  if (decision === "discard" && op.envelope) {
    // The cloud never applied it, so it is dropped here, and with it any later
    // entry naming a record it would have made.
    await mark(local, op.id, "refused", { code: "DISCARDED" });
    return { discarded: true, dependentsRefused: await refuseNaming(local, op) };
  }
  const switched = await cloud.post("/api/auth/set-company", { companyId: op.company_id });
  if (switched.status !== 200) throw new PcSyncAgentError("PC_SYNC_COMPANY_NOT_ALLOWED", { status: switched.status });
  const body = {
    deviceId: deliveryDeviceId(state.device_id, op.user_id, op.company_id),
    operationId: op.operation_id,
    kind: op.kind,
    localRef: op.local_ref,
    capturedAt: new Date(op.captured_at).toISOString(),
    ...entryBody(op),
    ...(decision === "approve"
      ? {
          pcKey: pcRecordKey(state.device_id, op.company_id),
          override: op.code,
          ...(mergeInto !== null ? { mergeInto } : {}),
        }
      : {}),
  };
  const path =
    decision === "approve" ? "/api/offline/pc-sync/operations" : "/api/offline/browser-sync/operations/discard";
  // The shared browser discard route checks the original owner after a switch.
  const res = decision === "discard"
    ? await cloud.post(path, body, {
        "X-Offline-Company-Id": String(op.company_id),
        "X-Offline-User-Id": op.user_id,
        "X-Idempotency-Key": op.operation_id,
      })
    : await cloud.post(path, body);
  if (res.status !== 200) {
    throw new PcSyncAgentError(res.body?.code || "PC_SYNC_DECISION_REFUSED", { status: res.status });
  }
  if (decision === "discard") {
    const receipt = res.body;
    const posted = receipt?.outcome === "cloud-applied" || receipt?.outcome === "already-present";
    const valid = posted
      ? Number.isSafeInteger(receipt.cloudRef) && receipt.cloudRef > 0
      : receipt?.outcome === "rejected-conflict" && receipt.cloudRef === null;
    if (!valid || receipt.operationId !== body.operationId || receipt.deviceId !== body.deviceId ||
        receipt.kind !== body.kind || receipt.localRef !== Number(body.localRef) ||
        receipt.companyId !== Number(op.company_id) || receipt.userId !== String(op.user_id)) {
      throw new PcSyncAgentError("PC_SYNC_RECEIPT_INVALID");
    }
    // The original posting may already have committed before a discard request.
    if (posted) {
      await mark(local, op.id, "applied", { code: null, receipt });
      return receipt;
    }
  }
  await mark(local, op.id, decision === "approve" ? "applied" : "refused", {
    code: decision === "approve" ? null : "DISCARDED",
    receipt: res.body,
  });
  return res.body;
}
