import { type BrowserOperationRecord } from "../db";

export function buildRequestHeaders(clientDate: string | null, token: string | null, record: BrowserOperationRecord) {
  return () => ({
    "Content-Type": "application/json",
    ...(clientDate ? { "X-Client-Date": clientDate } : {}),
    ...(token ? { "X-CSRF-Token": token } : {}),
    "X-Idempotency-Key": record.id,
  });
}
