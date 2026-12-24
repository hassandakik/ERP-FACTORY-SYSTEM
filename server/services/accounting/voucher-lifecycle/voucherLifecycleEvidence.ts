import type { LifecycleResult, LifecycleVoucherSnapshot } from "./voucherLifecycleService";
import { requiredTextCheck } from "../../../lib/requiredValue";

export class VoucherLifecycleError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "VoucherLifecycleError";
  }
}

export const required = requiredTextCheck(
  (message) => new VoucherLifecycleError("VOUCHER_LIFECYCLE_INPUT_REQUIRED", message)
);

export function positiveId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

export function assertReplayTarget(result: LifecycleResult, voucherId: number, state: LifecycleResult["state"]): void {
  const validReplacement =
    state === "REPLACED"
      ? positiveId(result.replacementVoucherId ?? 0) &&
        result.replacementVoucherId !== voucherId &&
        result.replacementVoucherId !== result.reversalVoucherId
      : result.replacementVoucherId == null;
  if (
    result.originalVoucherId !== voucherId ||
    result.state !== state ||
    !positiveId(result.reversalVoucherId) ||
    result.reversalVoucherId === voucherId ||
    !validReplacement
  ) {
    throw new VoucherLifecycleError(
      "VOUCHER_LIFECYCLE_REPLAY_MISMATCH",
      "Recorded operation does not match the requested voucher and operation"
    );
  }
}

export function assertCreatedVoucher(
  snapshot: LifecycleVoucherSnapshot,
  companyId: number,
  excludedIds: readonly number[]
): void {
  if (
    snapshot?.voucher?.companyId !== companyId ||
    !positiveId(snapshot.voucher.id) ||
    excludedIds.includes(snapshot.voucher.id)
  ) {
    throw new VoucherLifecycleError(
      "VOUCHER_LIFECYCLE_RESULT_MISMATCH",
      "Created voucher identity does not match the transaction"
    );
  }
}

export function assertPosted(snapshot: LifecycleVoucherSnapshot): void {
  const state = snapshot.voucher.lifecycleState ?? "POSTED";
  if (state !== "POSTED" || snapshot.voucher.reversalVoucherId || snapshot.voucher.replacementVoucherId) {
    throw new VoucherLifecycleError("VOUCHER_ALREADY_REVERSED", "Voucher has already been reversed or replaced");
  }
}
