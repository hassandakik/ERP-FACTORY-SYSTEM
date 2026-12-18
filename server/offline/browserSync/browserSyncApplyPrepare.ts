// Extracted from ./browserSyncApply.ts
import { hashEvidence } from "../../edge/edgeSyncStageProtocol.mjs";
import { validatePhase9Event } from "../../edge/eventProtocol.mjs";
import { BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { validateBrowserRentalReceiptEvent } from "./browserRentalReceiptProtocol";
import { PC_ENVELOPE_KINDS } from "./pcEnvelopeKinds";
import {
  BROWSER_LOCAL_REF_BASE,
  BROWSER_LOCAL_REF_MAX,
  BrowserOperationRefusal,
  browserOperationKind,
  type BrowserActor,
} from "./browserOperationKinds";
import type { BrowserOperationRequest, PreparedOperation } from "./browserSyncApplyTypes";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
/** A laptop's clock may run a little ahead; anything further is refused. */
const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

function refusalFrom(error: unknown): BrowserOperationRefusal {
  if (error instanceof Error && error.message) return new BrowserOperationRefusal(error.message);
  return new BrowserOperationRefusal("OFFLINE_BROWSER_INPUT_INVALID");
}

/** Build and validate the evidence envelope; refusals are the browser's input being wrong. */
function prepareEnvelopeOperation(actor: BrowserActor, request: BrowserOperationRequest): PreparedOperation {
  const stream = Object.prototype.hasOwnProperty.call(PC_ENVELOPE_KINDS, request.kind)
    ? PC_ENVELOPE_KINDS[request.kind]
    : null;
  const payload = request.envelope;
  if (
    !stream ||
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    payload.kind !== request.kind ||
    payload.actorUsername !== actor.username ||
    !Number.isSafeInteger(request.localRef) ||
    request.localRef < 1 ||
    request.localRef > BROWSER_LOCAL_REF_MAX
  ) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_REQUEST_INVALID");
  }
  const event = {
    sequence: "1",
    operationId: request.operationId.toLowerCase(),
    companyId: actor.companyId,
    actorUserId: actor.userId,
    kind: request.kind,
    localRef: request.localRef,
    payload,
    payloadSha256: hashEvidence(payload),
  };
  try {
    // Same company, person, operation id and local reference inside the payload, and a valid shape.
    validatePhase9Event(stream, event);
  } catch (error) {
    throw refusalFrom(error);
  }
  return { stream, event };
}

export function prepareBrowserOperation(
  actor: BrowserActor,
  request: BrowserOperationRequest,
  { allowEnvelope = false, allowPcOnly = allowEnvelope }: { allowEnvelope?: boolean; allowPcOnly?: boolean } = {}
): PreparedOperation {
  validateBrowserRequestIdentity(request);
  const captured = validateCapturedAt(request.capturedAt);
  if (request.envelope !== undefined) {
    if (!allowEnvelope) throw new BrowserOperationRefusal("OFFLINE_BROWSER_REQUEST_INVALID");
    return prepareEnvelopeOperation(actor, request);
  }
  const kind = browserOperationKind(request.kind);
  // A PC-only kind (it needs the PC's full local copy) is refused on the browser route.
  if (!kind || (kind.pcOnly && !allowPcOnly) || (kind.browserOnly && allowEnvelope)) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_KIND_NOT_SUPPORTED");
  }
  const capturedAt = new Date(captured).toISOString();
  let payload: Record<string, unknown>;
  try {
    payload = kind.build(request.input as Record<string, unknown>, {
      actor,
      deviceId: request.deviceId.toLowerCase(),
      operationId: request.operationId.toLowerCase(),
      localRef: request.localRef,
      capturedAt,
    }) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof BrowserOperationRefusal) throw error;
    // The envelope builders refuse malformed evidence with their own codes.
    throw refusalFrom(error);
  }
  const event = {
    sequence: "1",
    operationId: request.operationId.toLowerCase(),
    companyId: actor.companyId,
    actorUserId: actor.userId,
    kind: request.kind,
    localRef: request.localRef,
    payload,
    payloadSha256: hashEvidence(payload),
  };
  try {
    // New browser-only receipts deliberately do not expand the LAN registry.
    if (event.kind === BROWSER_RENT_RECEIPT_KIND) validateBrowserRentalReceiptEvent(event);
    else validatePhase9Event(kind.stream, event);
  } catch (error) {
    throw refusalFrom(error);
  }
  return { stream: kind.stream, event };
}

function validateBrowserRequestIdentity(request: BrowserOperationRequest) {
  if (
    typeof request.deviceId !== "string" ||
    !UUID.test(request.deviceId) ||
    typeof request.operationId !== "string" ||
    !UUID.test(request.operationId) ||
    !Number.isSafeInteger(request.localRef) ||
    (request.envelope === undefined && request.localRef < BROWSER_LOCAL_REF_BASE) ||
    request.localRef > BROWSER_LOCAL_REF_MAX
  ) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_REQUEST_INVALID");
  }
}

function validateCapturedAt(capturedAt: string) {
  if (typeof capturedAt !== "string" || !INSTANT.test(capturedAt)) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_REQUEST_INVALID");
  }
  const captured = Date.parse(capturedAt);
  if (!Number.isFinite(captured) || captured > Date.now() + MAX_CLOCK_SKEW_MS) {
    throw new BrowserOperationRefusal("OFFLINE_BROWSER_CLOCK_AHEAD");
  }
  return captured;
}
