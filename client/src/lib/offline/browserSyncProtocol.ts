import type { BrowserOperationRecord } from "../db";
import { isBrowserReceiptDate } from "@shared/browserReceiptDate";

/** The server compares these expectations with the live session before it binds a new device. */
export function browserOperationRequest(
  record: BrowserOperationRecord,
  input: Record<string, unknown>,
  token: string,
  discard = false
): RequestInit {
  return {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    // Timeout before another tab may recover the two-minute sending lease.
    signal: AbortSignal.timeout?.(90_000),
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": token,
      "X-Idempotency-Key": record.id,
      "X-Offline-Company-Id": String(record.companyId),
      "X-Offline-User-Id": record.userId,
    },
    body: JSON.stringify({
      deviceId: record.deviceId,
      operationId: record.id,
      kind: record.kind,
      localRef: record.localRef,
      capturedAt: record.capturedAt,
      input,
      ...(discard ? {} : { override: record.overrideCode }),
    }),
  };
}

/**
 * An acknowledgement and a discard must prove the same identity. An earlier
 * successful posting can win the race with a request to abandon it.
 */
export function receiptPatch(
  record: BrowserOperationRecord,
  body: Record<string, unknown>
): Partial<BrowserOperationRecord> | null {
  if (
    body.operationId !== record.id ||
    body.companyId !== record.companyId ||
    body.userId !== record.userId ||
    body.deviceId !== record.deviceId ||
    body.kind !== record.kind ||
    body.localRef !== record.localRef
  ) return null;
  const cleared = {
    attempts: record.attempts + 1,
    nextAttemptAt: 0,
    overrideCode: null,
    conflictCode: null,
    conflictOverridable: false,
    lastError: null,
  };
  const { outcome, cloudRef, businessDate } = body;
  if (outcome === "rejected-conflict" && cloudRef === null && businessDate === null) {
    return { ...cleared, state: "discarded", outcome, cloudRef };
  }
  if (
    (outcome !== "cloud-applied" && outcome !== "already-present") ||
    typeof cloudRef !== "number" ||
    !Number.isSafeInteger(cloudRef) ||
    cloudRef < 1 ||
    !isBrowserReceiptDate(businessDate)
  ) return null;
  return { ...cleared, state: "synced", outcome, cloudRef, syncedAt: Date.now() };
}

/** Error strings from an intermediary may contain personal data or arbitrary HTML. */
export function responseCode(status: number, body: Record<string, unknown>): string {
  return typeof body.code === "string" && /^[A-Z0-9_]{1,100}$/.test(body.code) ? body.code : `HTTP_${status}`;
}
