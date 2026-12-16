import Decimal from "decimal.js";
import type { PostingActor, PostingSourceIdentity } from "../centralPostingEngine";
import {
  assertCreatedVoucher,
  assertPosted,
  assertReplayTarget,
  positiveId,
  required,
  VoucherLifecycleError,
} from "./voucherLifecycleEvidence";
import { defined } from "@shared/defined";

export { VoucherLifecycleError } from "./voucherLifecycleEvidence";

export type VoucherLifecycleState = "POSTED" | "REVERSED" | "REPLACED";

export interface LifecycleVoucherSnapshot {
  voucher: {
    id: number;
    companyId: number;
    voucherNumber: string;
    voucherType: string;
    voucherDate: string;
    totalAmount: string;
    description?: string | null;
    lifecycleState?: VoucherLifecycleState | null;
    reversalVoucherId?: number | null;
    replacementVoucherId?: number | null;
  };
  entries: Array<{
    ledgerAccountId?: number | null;
    bankAccountId?: number | null;
    fixedAssetId?: number | null;
    supplierId?: number | null;
    employeeId?: number | null;
    customerId?: number | null;
    factorySupplierId?: number | null;
    debitAmount?: string | null;
    creditAmount?: string | null;
    narration?: string | null;
  }>;
}

/** All methods must participate in the caller's same rollback-capable company transaction. */
export interface VoucherLifecycleAdapter {
  lockVoucher(input: { tx: unknown; companyId: number; voucherId: number }): Promise<LifecycleVoucherSnapshot | null>;
  findOperation(input: { tx: unknown; companyId: number; idempotencyKey: string }): Promise<LifecycleResult | null>;
  createReversal(input: {
    tx: unknown;
    original: LifecycleVoucherSnapshot;
    reversalDate: string;
    reason: string;
    actor: PostingActor;
    source: PostingSourceIdentity;
    entries: LifecycleVoucherSnapshot["entries"];
  }): Promise<LifecycleVoucherSnapshot>;
  createReplacement?(input: {
    tx: unknown;
    original: LifecycleVoucherSnapshot;
    reversal: LifecycleVoucherSnapshot;
    request: ReplaceVoucherRequest;
  }): Promise<LifecycleVoucherSnapshot>;
  reverseLinkedEffects(input: {
    tx: unknown;
    original: LifecycleVoucherSnapshot;
    reversal: LifecycleVoucherSnapshot;
    actor: PostingActor;
    reason: string;
  }): Promise<void>;
  markReversed(input: {
    tx: unknown;
    originalVoucherId: number;
    reversalVoucherId: number;
    replacementVoucherId?: number | null;
  }): Promise<void>;
  recordOperation(input: {
    tx: unknown;
    companyId: number;
    idempotencyKey: string;
    operation: "REVERSE" | "REPLACE";
    result: LifecycleResult;
    actor: PostingActor;
    reason: string;
  }): Promise<void>;
}

export interface ReverseVoucherRequest {
  tx: unknown;
  companyId: number;
  voucherId: number;
  reversalDate: string;
  reason: string;
  idempotencyKey: string;
  actor?: PostingActor;
  source: PostingSourceIdentity;
}

export interface ReplaceVoucherRequest extends ReverseVoucherRequest {
  replacementPayload: unknown;
}

export interface LifecycleResult {
  originalVoucherId: number;
  reversalVoucherId: number;
  replacementVoucherId?: number | null;
  state: "REVERSED" | "REPLACED";
  idempotent: boolean;
}

function reversalAmount(value: string | null | undefined, index: number): Decimal {
  try {
    const amount = new Decimal(value ?? "0");
    if (amount.isFinite() && !amount.isNegative()) return amount;
  } catch {
    // Invalid stored decimal text must produce the same stable refusal.
  }
  throw new VoucherLifecycleError("VOUCHER_REVERSAL_AMOUNT_INVALID", `Entry ${index + 1} has an invalid amount`);
}

function reversalEntries(snapshot: LifecycleVoucherSnapshot): LifecycleVoucherSnapshot["entries"] {
  return snapshot.entries.map((entry, index) => {
    const debit = reversalAmount(entry.debitAmount, index);
    const credit = reversalAmount(entry.creditAmount, index);
    return {
      ...entry,
      debitAmount: credit.toFixed(),
      creditAmount: debit.toFixed(),
      narration: entry.narration ? `Reversal: ${entry.narration}` : `Reversal of ${snapshot.voucher.voucherNumber}`,
    };
  });
}

async function beginOperation(
  adapter: VoucherLifecycleAdapter,
  request: ReverseVoucherRequest,
  state: LifecycleResult["state"]
): Promise<{ existing: LifecycleResult | null; original?: LifecycleVoucherSnapshot }> {
  required(request.reason, "reason");
  required(request.reversalDate, "reversalDate");
  required(request.idempotencyKey, "idempotencyKey");
  if (!positiveId(request.companyId) || !positiveId(request.voucherId)) {
    throw new VoucherLifecycleError("VOUCHER_LIFECYCLE_TARGET_INVALID", "Valid companyId and voucherId are required");
  }
  const existing = await adapter.findOperation({
    tx: request.tx,
    companyId: request.companyId,
    idempotencyKey: request.idempotencyKey,
  });
  if (existing) {
    assertReplayTarget(existing, request.voucherId, state);
    return { existing: { ...existing, idempotent: true } };
  }
  const original = await adapter.lockVoucher({
    tx: request.tx,
    companyId: request.companyId,
    voucherId: request.voucherId,
  });
  if (!original) throw new VoucherLifecycleError("VOUCHER_NOT_FOUND", "Voucher was not found in the requested company");
  if (original.voucher.companyId !== request.companyId || original.voucher.id !== request.voucherId) {
    throw new VoucherLifecycleError(
      "VOUCHER_LIFECYCLE_ORIGINAL_MISMATCH",
      "Locked voucher does not match the requested company and voucher"
    );
  }
  assertPosted(original);
  return { existing: null, original };
}

async function createLifecycleReversal(
  adapter: VoucherLifecycleAdapter,
  request: ReverseVoucherRequest,
  original: LifecycleVoucherSnapshot,
  actor: PostingActor
): Promise<LifecycleVoucherSnapshot> {
  const reversal = await adapter.createReversal({
    tx: request.tx,
    original,
    reversalDate: request.reversalDate,
    reason: request.reason,
    actor,
    source: request.source,
    entries: reversalEntries(original),
  });
  assertCreatedVoucher(reversal, request.companyId, [original.voucher.id]);
  await adapter.reverseLinkedEffects({ tx: request.tx, original, reversal, actor, reason: request.reason });
  return reversal;
}

export async function reverseVoucherTx(
  adapter: VoucherLifecycleAdapter,
  request: ReverseVoucherRequest
): Promise<LifecycleResult> {
  const started = await beginOperation(adapter, request, "REVERSED");
  if (started.existing) return started.existing;
  const original = defined(started.original, "locked original voucher");
  const actor = request.actor ?? {};
  const reversal = await createLifecycleReversal(adapter, request, original, actor);
  await adapter.markReversed({
    tx: request.tx,
    originalVoucherId: original.voucher.id,
    reversalVoucherId: reversal.voucher.id,
  });
  const result: LifecycleResult = {
    originalVoucherId: original.voucher.id,
    reversalVoucherId: reversal.voucher.id,
    replacementVoucherId: null,
    state: "REVERSED",
    idempotent: false,
  };
  await adapter.recordOperation({
    tx: request.tx,
    companyId: request.companyId,
    idempotencyKey: request.idempotencyKey,
    operation: "REVERSE",
    result,
    actor,
    reason: request.reason,
  });
  return result;
}

export async function replaceVoucherTx(
  adapter: VoucherLifecycleAdapter,
  request: ReplaceVoucherRequest
): Promise<LifecycleResult> {
  if (!adapter.createReplacement) {
    throw new VoucherLifecycleError("VOUCHER_REPLACEMENT_UNSUPPORTED", "Replacement adapter is not configured");
  }
  const started = await beginOperation(adapter, request, "REPLACED");
  if (started.existing) return started.existing;
  const original = defined(started.original, "locked original voucher");
  const actor = request.actor ?? {};
  const reversal = await createLifecycleReversal(adapter, request, original, actor);
  const replacement = await adapter.createReplacement({ tx: request.tx, original, reversal, request });
  assertCreatedVoucher(replacement, request.companyId, [original.voucher.id, reversal.voucher.id]);
  await adapter.markReversed({
    tx: request.tx,
    originalVoucherId: original.voucher.id,
    reversalVoucherId: reversal.voucher.id,
    replacementVoucherId: replacement.voucher.id,
  });
  const result: LifecycleResult = {
    originalVoucherId: original.voucher.id,
    reversalVoucherId: reversal.voucher.id,
    replacementVoucherId: replacement.voucher.id,
    state: "REPLACED",
    idempotent: false,
  };
  await adapter.recordOperation({
    tx: request.tx,
    companyId: request.companyId,
    idempotencyKey: request.idempotencyKey,
    operation: "REPLACE",
    result,
    actor,
    reason: request.reason,
  });
  return result;
}
