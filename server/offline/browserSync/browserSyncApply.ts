/**
 * Standalone browser offline mode (Phase 14): applies one operation a laptop's
 * browser recorded while offline, directly in the cloud, exactly once.
 *
 * It reuses the Phase 9 replay machinery unchanged: the evidence envelope and
 * its validator, the per-kind handlers (authorize → apply → verify) and the
 * immutable receipt table `factory_edge_applied_events`. The browser device id
 * takes the place of a factory site id, so records the browser created offline
 * (local ids from 1,000,000,000) are resolved through their own receipts, as
 * LAN records are.
 *
 * Rules:
 * - the signed-in user and company are the actor; the browser cannot name them;
 * - the same operation id returns its stored receipt (lost acknowledgement),
 *   and a different payload under that id is refused;
 * - a device id belongs to one user in one company, and never to a factory site;
 * - a cloud disagreement rolls back and is reported as a conflict: the cloud is
 *   never overwritten. Only an Admin or Developer may approve a conflict code
 *   the kind declares overridable; anything else is discarded by the user;
 * - every write runs in one transaction with its receipt.
 */
import type { PoolClient } from "pg";
import { isRecord } from "@shared/typeGuards";
import { pool } from "../../db";
import { phase9OverridableConflicts } from "../../edge/eventProtocol.mjs";
import { Phase9EventConflict } from "../../edge/cloudEventStore.mjs";
import { Phase9StockItemNotYetSynced, translatePhase9LanStockItems } from "../../edge/stockItemMap.mjs";
import { Phase9PcRecordNotYetSynced, translatePhase9PcRecords } from "../../edge/pcRecordMap.mjs";
import { pcRequestExtras } from "./pcRequestExtras";
import { PC_ENVELOPE_KINDS } from "./pcEnvelopeKinds";

export { PC_ENVELOPE_KINDS };
import { PHASE9_HANDLERS } from "../../edge/eventStreamOperatorApply";
import { BrowserOperationRefusal, type BrowserActor } from "./browserOperationKinds";
import { checkPosCashReplayAccess, inTenantTransaction, lockDevice, reviewerRole } from "./browserSyncApplyDb";
import { UUID, prepareBrowserOperation } from "./browserSyncApplyPrepare";
import {
  BrowserSyncRefusal,
  type BrowserApplyOptions,
  type BrowserApplyResult,
  type BrowserOperationRequest,
  type BrowserReceipt,
  type PreparedOperation,
} from "./browserSyncApplyTypes";

/**
 * The apply handlers seen without their per-kind event types. Each handler is
 * looked up by the kind of the event it receives, and that event was prepared
 * and validated for exactly that kind, so the kind-erased view is safe.
 */
interface Phase9KindHandler {
  authorize(client: PoolClient, event: unknown): Promise<unknown>;
  apply(
    client: PoolClient,
    event: unknown,
    context: { readonly overrideConflicts: readonly string[]; siteId: string; pcRecordSite: string; mergeInto?: number }
  ): Promise<unknown>;
  verify(client: PoolClient, event: unknown, result: unknown): Promise<unknown>;
}

const PHASE9_KIND_HANDLERS: Readonly<Partial<Record<string, Phase9KindHandler>>> = PHASE9_HANDLERS;

export { BrowserSyncRefusal, prepareBrowserOperation };
export type { BrowserApplyOptions, BrowserApplyResult, BrowserOperationRequest, BrowserReceipt };

/** Handler refusals that no retry can fix (the entry is refused, not retried). */
const PERMANENT_APPLY_REFUSALS: ReadonlySet<string> = new Set([
  "PHASE9_ATTACHMENT_FILE_NOT_STAGED",
  "PHASE9_ATTACHMENT_FILE_SIZE_MISMATCH",
]);

export async function browserSyncInstalled(client: Pick<PoolClient, "query"> = pool): Promise<boolean> {
  const found = await client.query(
    `SELECT to_regclass('public.factory_edge_applied_events') IS NOT NULL
        AND to_regclass('public.factory_edge_stock_item_map') IS NOT NULL AS ready`
  );
  return found.rows[0]?.ready === true;
}

function receiptOf(row: Record<string, unknown>, replayed: boolean): BrowserReceipt {
  return {
    operationId: String(row.operation_id),
    kind: String(row.operation_kind),
    outcome: row.outcome as BrowserReceipt["outcome"],
    cloudRef: row.cloud_ref == null ? null : Number(row.cloud_ref),
    businessDate: row.business_date == null ? null : String(row.business_date).slice(0, 10),
    replayed,
  };
}

const RECEIPT_COLUMNS = `operation_id::text AS operation_id, operation_kind, outcome, cloud_ref,
  business_date::text AS business_date, payload_sha256, local_ref`;

/** The stored outcome of this operation, or a refusal if the id was reused with different content. */
async function priorReceipt(
  client: PoolClient,
  actor: BrowserActor,
  deviceId: string,
  prepared: PreparedOperation
): Promise<BrowserReceipt | null> {
  const prior = await client.query(
    `SELECT ${RECEIPT_COLUMNS} FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND operation_id = $2::uuid AND company_id = $3`,
    [deviceId, prepared.event.operationId, actor.companyId]
  );
  if (!prior.rows.length) return null;
  const row = prior.rows[0];
  if (
    row.payload_sha256 !== prepared.event.payloadSha256 ||
    row.operation_kind !== prepared.event.kind ||
    Number(row.local_ref) !== prepared.event.localRef
  ) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
  }
  return receiptOf(row, true);
}

async function insertReceipt(
  client: PoolClient,
  deviceId: string,
  prepared: PreparedOperation,
  result: { outcome: BrowserReceipt["outcome"]; cloudRef: number | null; businessDate: string | null }
): Promise<BrowserReceipt> {
  const next = await client.query(
    `SELECT COALESCE(max(sequence), 0) + 1 AS next FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND stream = $2`,
    [deviceId, prepared.stream]
  );
  const e = prepared.event;
  const inserted = await client.query(
    `INSERT INTO factory_edge_applied_events
       (site_id, stream, sequence, operation_id, company_id, actor_user_id, operation_kind,
        local_ref, cloud_ref, payload_sha256, business_date, outcome)
     VALUES ($1::uuid, $2, $3::bigint, $4::uuid, $5, $6, $7, $8, $9, $10, $11::date, $12)
     RETURNING ${RECEIPT_COLUMNS}`,
    [
      deviceId,
      prepared.stream,
      String(next.rows[0].next),
      e.operationId,
      e.companyId,
      e.actorUserId,
      e.kind,
      e.localRef,
      result.cloudRef,
      e.payloadSha256,
      result.businessDate,
      result.outcome,
    ]
  );
  return receiptOf(inserted.rows[0], false);
}

export async function applyBrowserOperation(
  actor: BrowserActor,
  request: BrowserOperationRequest,
  options: BrowserApplyOptions = {}
): Promise<BrowserApplyResult> {
  let prepared: PreparedOperation;
  try {
    prepared = prepareBrowserOperation(actor, request, { allowEnvelope: options.allowEnvelope === true });
  } catch (error) {
    if (error instanceof BrowserOperationRefusal) return { status: "invalid", code: error.message };
    throw error;
  }
  const deviceId = request.deviceId.toLowerCase();
  try {
    return await inTenantTransaction(actor.companyId, async (client) => {
      await lockDevice(client, actor, deviceId);
      const prior = await priorReceipt(client, actor, deviceId, prepared);
      if (prior) return { status: "applied" as const, receipt: prior };

      // An exact, device-bound receipt can be recovered after midnight. A
      // new posting still has to match the server-validated business date.
      if (options.posCashBusinessDate !== undefined) {
        const voucherDate = isRecord(request.input) ? request.input.voucherDate : undefined;
        if (voucherDate !== options.posCashBusinessDate) {
          throw new BrowserSyncRefusal("OFFLINE_BROWSER_KIND_NOT_SUPPORTED", 422);
        }
        await checkPosCashReplayAccess(
          client,
          actor,
          prepared.event.payload.locationId,
          prepared.event.payload.paymentAccountId
        );
      }

      const override = typeof request.override === "string" && request.override ? request.override : null;
      const pcRoute = options.allowEnvelope === true;
      const extras = pcRequestExtras(request, { pcRoute, deviceId, kind: prepared.event.kind, override });
      if (!extras) throw new BrowserSyncRefusal("OFFLINE_BROWSER_REQUEST_INVALID", 400);
      if (override) {
        const allowed = phase9OverridableConflicts(prepared.stream, prepared.event.kind).includes(override);
        const preApproved = options.preApprovedOverrides?.includes(override) === true;
        if (!allowed || !(preApproved || (await reviewerRole(client, actor)))) {
          throw new BrowserSyncRefusal("OFFLINE_BROWSER_OVERRIDE_NOT_ALLOWED", 403);
        }
      }
      const handler = PHASE9_KIND_HANDLERS[prepared.event.kind];
      if (!handler) throw new BrowserSyncRefusal("OFFLINE_BROWSER_KIND_NOT_SUPPORTED", 400);
      // Records the device made itself (stock items; a PC's customers and their
      // ledgers) are named by the cloud's ids before the handler sees them.
      const handled = await translatePhase9PcRecords(
        client,
        extras.recordSite,
        await translatePhase9LanStockItems(client, deviceId, prepared.event)
      );
      await handler.authorize(client, handled);
      const result = (await handler.apply(client, handled, {
        overrideConflicts: override ? [override] : [],
        siteId: deviceId,
        pcRecordSite: extras.recordSite,
        ...(extras.mergeInto !== undefined ? { mergeInto: extras.mergeInto } : {}),
      })) as { outcome: "cloud-applied" | "already-present"; cloudRef: number; businessDate: string };
      if (matchesResult(result)) {
        throw new BrowserSyncRefusal("OFFLINE_BROWSER_APPLY_RESULT_INVALID", 500);
      }
      // Never trust the write: read it back before the receipt commits.
      if (!(await handler.verify(client, handled, result))) {
        throw new BrowserSyncRefusal("OFFLINE_BROWSER_READ_AFTER_APPLY_FAILED", 500);
      }
      const receipt = await insertReceipt(client, deviceId, prepared, result);
      if (options.afterApply) await options.afterApply(client, receipt, override);
      return { status: "applied" as const, receipt };
    });
  } catch (error) {
    if (error instanceof Phase9EventConflict) {
      return {
        status: "conflict",
        code: error.message,
        overridable: phase9OverridableConflicts(prepared.stream, prepared.event.kind).includes(error.message),
        detail: error.detail ?? {},
      };
    }
    if (error instanceof Phase9StockItemNotYetSynced || error instanceof Phase9PcRecordNotYetSynced) {
      return { status: "waiting", code: error.message };
    }
    // A PC sends a file's bytes before its record, so these cannot succeed on a
    // retry: refuse the entry instead of answering "try again" forever.
    if (error instanceof Error && PERMANENT_APPLY_REFUSALS.has(error.message)) {
      return { status: "invalid", code: error.message };
    }
    throw error;
  }
}

function matchesResult(result: {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}) {
  return (
    !result ||
    !["cloud-applied", "already-present"].includes(result.outcome) ||
    !Number.isSafeInteger(result.cloudRef) ||
    result.cloudRef < 1 ||
    typeof result.businessDate !== "string"
  );
}

/**
 * The user gives up a held operation: it is recorded as rejected so records
 * that depend on it fail cleanly instead of applying against nothing. The
 * cloud data is untouched.
 */
export async function discardBrowserOperation(
  actor: BrowserActor,
  request: BrowserOperationRequest
): Promise<BrowserReceipt> {
  // Giving up a held entry never posts anything, so a PC-only kind (a held
  // journal) may be discarded through this path too.
  const prepared = prepareBrowserOperation(actor, request, { allowPcOnly: true });
  const deviceId = request.deviceId.toLowerCase();
  return inTenantTransaction(actor.companyId, async (client) => {
    await lockDevice(client, actor, deviceId);
    const prior = await priorReceipt(client, actor, deviceId, prepared);
    if (prior) return prior;
    return insertReceipt(client, deviceId, prepared, {
      outcome: "rejected-conflict",
      cloudRef: null,
      businessDate: null,
    });
  });
}

/** Receipts this user's device already has: recovers acknowledgements lost in transit. */
export async function listBrowserReceipts(
  actor: BrowserActor,
  deviceId: string,
  operationIds: string[]
): Promise<BrowserReceipt[]> {
  if (!UUID.test(deviceId) || operationIds.length > 500 || operationIds.some((id) => !UUID.test(id))) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_REQUEST_INVALID", 400);
  }
  if (operationIds.length === 0) return [];
  const found = await pool.query(
    `SELECT ${RECEIPT_COLUMNS} FROM factory_edge_applied_events
      WHERE site_id = $1::uuid AND company_id = $2 AND actor_user_id = $3 AND operation_id = ANY($4::uuid[])`,
    [deviceId.toLowerCase(), actor.companyId, actor.userId, operationIds.map((id) => id.toLowerCase())]
  );
  return found.rows.map((row) => receiptOf(row, true));
}
