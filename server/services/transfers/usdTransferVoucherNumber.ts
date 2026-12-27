import { sha256Hex } from "../../lib/sha256";

/**
 * USD voucher number for one side of a transfer. The posting engine includes
 * voucherNumber in its request fingerprint, so a retry with the same
 * clientRequestId must rebuild the same number to replay instead of being
 * refused. Derived from clientRequestId the same way as the Kwacha numbers;
 * only a request without a clientRequestId (no retry identity) falls back to
 * the legacy timestamp.
 */
export function usdTransferVoucherNumber(prefix: string, clientRequestId: string | undefined, timestamp: number) {
  if (!clientRequestId) return `${prefix}-${timestamp}`;
  const digest = sha256Hex(clientRequestId).slice(0, 24);
  return `${prefix}-${digest}`;
}
