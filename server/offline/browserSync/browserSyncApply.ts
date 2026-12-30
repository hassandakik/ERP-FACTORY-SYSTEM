import type { Phase9KindHandler } from "./Phase9KindHandler";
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
 * - the receipt and writes share a transaction except POS, where the sale
 *   service commits independently using the operation ID as its retry key.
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
import { PHASE9_HANDLERS } from "../../edge/eventStreamOperatorApply";
import { BrowserOperationRefusal, type BrowserActor } from "./browserOperationKinds";
import { checkPosCashReplayAccess, inTenantTransaction, lockDevice, reviewerRole } from "./browserSyncApplyDb";
import { assertBrowserPostingAccess, verifyRecoveredSale } from "./browserPostingAccess";
import { verifyBrowserJournal } from "./browserJournalAccess";
import { PHASE9_RECEIVING_KIND } from "../../edge/receivingEnvelope.mjs";
import { verifyBrowserReceiving } from "./browserReceivingSnapshot";
import { PHASE9_FACTORY_REQUEST_KIND } from "../../edge/factoryRequestEnvelope.mjs";
import { nameSharedRecords, shareCreatedRecord } from "../pcSync/pcSharedRecords";
import { browserFactoryScanHandler } from "./browserFactoryScanApply";
import { BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { browserRentalReceiptHandler } from "./browserRentalReceiptApply";
import { verifyBrowserPartyCreation, browserConflictRequiresReview } from "./browserPartyCreation";
import { lockBrowserDelivery, refuseDiscardOfPostedSale, validateBrowserSubmission } from "./browserDeliveryGuard";
import { prepareBrowserOperation } from "./browserSyncApplyPrepare";
import {
  BrowserSyncRefusal,
  type BrowserApplyOptions,
  type BrowserApplyResult,
  type BrowserOperationRequest,
  type BrowserReceipt,
  type PreparedOperation,
} from "./browserSyncApplyTypes";
import { priorReceipt, insertReceipt } from "./browserSyncReceipts";
export { listBrowserReceipts } from "./browserSyncReceipts";

export { PC_ENVELOPE_KINDS };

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

export async function applyBrowserOperation(
  actor: BrowserActor,
  request: BrowserOperationRequest,
  options: BrowserApplyOptions = {}
): Promise<BrowserApplyResult> {
  let prepared: PreparedOperation;
  try {
    prepared = prepareBrowserOperation(actor, request, { allowEnvelope: options.allowEnvelope === true });
    if (options.allowEnvelope !== true) validateBrowserSubmission(actor, request);
  } catch (error) {
    if (error instanceof BrowserOperationRefusal) return { status: "invalid", code: error.message };
    throw error;
  }
  const deviceId = request.deviceId.toLowerCase();
  try {
    return await inTenantTransaction(actor.companyId, async (client) => {
      await lockDevice(client, actor, deviceId);
      const pcRoute = options.allowEnvelope === true;
      const access = pcRoute ? null : await lockBrowserDelivery(client, actor, deviceId, prepared);
      const prior = await priorReceipt(client, actor, deviceId, prepared, !pcRoute);
      if (prior) return { status: "applied" as const, receipt: prior };
      if (access) await assertBrowserPostingAccess(client, access, prepared.event);
      // An exact receipt may be recovered after midnight; new postings must
      // still match the verified business date and the cashier's live till.
      if (options.posCashBusinessDate !== undefined) {
        await assertCashReplay(client, actor, request, prepared, options.posCashBusinessDate);
      }

      const override = typeof request.override === "string" && request.override ? request.override : null;
      const extras = pcRequestExtras(request, { pcRoute, deviceId, kind: prepared.event.kind, override });
      if (!extras) throw new BrowserSyncRefusal("OFFLINE_BROWSER_REQUEST_INVALID", 400);
      await assertOverrideAllowed(client, actor, prepared, options, override);
      const handler = resolveApplyHandler(pcRoute, prepared.event.kind);
      // Records the device made itself (stock items; a PC's customers and their
      // ledgers) are named by the cloud's ids before the handler sees them.
      const sharing = { pcRoute, recordSite: extras.recordSite, deviceId };
      const named = await nameSharedRecords(client, sharing, prepared.event);
      const handled = await translatePhase9PcRecords(
        client,
        extras.recordSite,
        await translatePhase9LanStockItems(client, deviceId, named)
      );
      await handler.authorize(client, handled);
      const result = (await handler.apply(client, handled, {
        overrideConflicts: override ? [override] : [],
        ...(!pcRoute && prepared.event.kind === PHASE9_RECEIVING_KIND ? { browserReceiving: true } : {}),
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
      await shareCreatedRecord(client, sharing, prepared.event, result.cloudRef);
      if (!pcRoute) {
        await verifyBrowserJournal(client, handled, result.cloudRef);
        await verifyBrowserReceiving(client, handled, result.cloudRef);
        await verifyBrowserPartyCreation(client, handled, result.cloudRef, deviceId, result.outcome);
      }
      if (!pcRoute && result.outcome === "already-present") {
        await verifyRecoveredSale(client, handled, result.cloudRef);
      }
      const receipt = await insertReceipt(client, deviceId, prepared, result, !pcRoute);
      if (options.afterApply) await options.afterApply(client, receipt, override);
      return { status: "applied" as const, receipt };
    });
  } catch (error) {
    return classifyApplyFailure(error, prepared, options);
  }
}

function classifyApplyFailure(
  error: unknown,
  prepared: PreparedOperation,
  options: BrowserApplyOptions
): BrowserApplyResult {
  if (error instanceof Phase9EventConflict) {
    return {
      status: "conflict",
      code: error.message,
      overridable:
        !(options.allowEnvelope !== true && browserConflictRequiresReview(prepared.event.kind)) &&
        phase9OverridableConflicts(prepared.stream, prepared.event.kind).includes(error.message),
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

function resolveApplyHandler(pcRoute: boolean, kind: string) {
  const handler: Phase9KindHandler | undefined =
    !pcRoute && kind === BROWSER_RENT_RECEIPT_KIND
      ? browserRentalReceiptHandler
      : !pcRoute && kind === PHASE9_FACTORY_REQUEST_KIND
        ? browserFactoryScanHandler
        : PHASE9_KIND_HANDLERS[kind];
  if (!handler) throw new BrowserSyncRefusal("OFFLINE_BROWSER_KIND_NOT_SUPPORTED", 400);
  return handler;
}

async function assertOverrideAllowed(
  client: PoolClient,
  actor: BrowserActor,
  prepared: PreparedOperation,
  options: BrowserApplyOptions,
  override: string | null
) {
  if (override) {
    if (options.allowEnvelope !== true && browserConflictRequiresReview(prepared.event.kind)) {
      throw new BrowserSyncRefusal("OFFLINE_BROWSER_OVERRIDE_NOT_ALLOWED", 403);
    }
    const allowed = phase9OverridableConflicts(prepared.stream, prepared.event.kind).includes(override);
    const preApproved = options.preApprovedOverrides?.includes(override) === true;
    if (!allowed || !(preApproved || (await reviewerRole(client, actor)))) {
      throw new BrowserSyncRefusal("OFFLINE_BROWSER_OVERRIDE_NOT_ALLOWED", 403);
    }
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
    await lockBrowserDelivery(client, actor, deviceId, prepared);
    const prior = await priorReceipt(client, actor, deviceId, prepared, true);
    if (prior) return prior;
    await refuseDiscardOfPostedSale(client, prepared);
    return insertReceipt(
      client,
      deviceId,
      prepared,
      { outcome: "rejected-conflict", cloudRef: null, businessDate: null },
      true
    );
  });
}

async function assertCashReplay(
  client: PoolClient,
  actor: BrowserActor,
  request: BrowserOperationRequest,
  prepared: PreparedOperation,
  businessDate: NonNullable<BrowserApplyOptions["posCashBusinessDate"]>
) {
  const voucherDate = isRecord(request.input) ? request.input.voucherDate : undefined;
  if (voucherDate !== businessDate) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_KIND_NOT_SUPPORTED", 422);
  }
  await checkPosCashReplayAccess(
    client,
    actor,
    prepared.event.payload.locationId,
    prepared.event.payload.paymentAccountId
  );
}
