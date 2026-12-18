/**
 * The adapter-driven voucher lifecycle: input checks, idempotent replay, the
 * posted-only rule, mirrored reversal lines and the order of adapter calls for
 * a reversal and a replacement.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  replaceVoucherTx,
  reverseVoucherTx,
  VoucherLifecycleError,
  type LifecycleResult,
  type LifecycleVoucherSnapshot,
  type ReplaceVoucherRequest,
  type VoucherLifecycleAdapter,
} from "../server/services/accounting/voucher-lifecycle/voucherLifecycleService";
import type { PostingSourceIdentity } from "../server/services/accounting/centralPostingEngineHelpers";

const tx = { id: "tx" };
const source = { sourceType: "voucher-edit", sourceId: "77" } as PostingSourceIdentity;

const snapshot = (id: number, over: Partial<LifecycleVoucherSnapshot["voucher"]> = {}): LifecycleVoucherSnapshot => ({
  voucher: {
    id,
    companyId: 3,
    voucherNumber: `JV-${id}`,
    voucherType: "Journal",
    voucherDate: "2026-10-01",
    totalAmount: "100.00",
    ...over,
  },
  entries: [
    { ledgerAccountId: 1, debitAmount: "100.50", creditAmount: null, narration: "Rent" },
    { customerId: 9, debitAmount: "0", creditAmount: "100.50" },
  ],
});

let calls: string[];
/** Every adapter member (the optional replacement one included) as a vi.fn mock of its own signature. */
type MockedAdapter = {
  [K in keyof VoucherLifecycleAdapter]-?: NonNullable<VoucherLifecycleAdapter[K]> extends (...args: infer A) => infer R
    ? Mock<(...args: A) => R>
    : never;
};

let adapter: MockedAdapter;

beforeEach(() => {
  calls = [];
  const track =
    <T>(name: string, value: T) =>
    async (input: unknown) => {
      calls.push(name);
      void input;
      return value;
    };
  adapter = {
    findOperation: vi.fn<VoucherLifecycleAdapter["findOperation"]>(track("findOperation", null)),
    lockVoucher: vi.fn<VoucherLifecycleAdapter["lockVoucher"]>(track("lockVoucher", snapshot(10))),
    createReversal: vi.fn<VoucherLifecycleAdapter["createReversal"]>(track("createReversal", snapshot(11))),
    reverseLinkedEffects: vi.fn<VoucherLifecycleAdapter["reverseLinkedEffects"]>(
      track("reverseLinkedEffects", undefined)
    ),
    markReversed: vi.fn<VoucherLifecycleAdapter["markReversed"]>(track("markReversed", undefined)),
    recordOperation: vi.fn<VoucherLifecycleAdapter["recordOperation"]>(track("recordOperation", undefined)),
    createReplacement: vi.fn<NonNullable<VoucherLifecycleAdapter["createReplacement"]>>(
      track("createReplacement", snapshot(12))
    ),
  };
});

const request = (over: Record<string, unknown> = {}) => ({
  tx,
  companyId: 3,
  voucherId: 10,
  reversalDate: "2026-10-20",
  reason: "Wrong account",
  idempotencyKey: "rev-1",
  actor: { userId: "u1" },
  source,
  ...over,
});

const replaceRequest = (replacementPayload: unknown, over: Record<string, unknown> = {}): ReplaceVoucherRequest => ({
  ...request(over),
  replacementPayload,
});

async function lifecycleError(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(VoucherLifecycleError);
  expect((error as Error).name).toBe("VoucherLifecycleError");
  return error as VoucherLifecycleError;
}

describe("reverseVoucherTx", () => {
  it("posts mirrored lines, reverses linked effects and records the operation", async () => {
    const result = await reverseVoucherTx(adapter, request());
    expect(result).toEqual({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      replacementVoucherId: null,
      state: "REVERSED",
      idempotent: false,
    });
    expect(calls).toEqual([
      "findOperation",
      "lockVoucher",
      "createReversal",
      "reverseLinkedEffects",
      "markReversed",
      "recordOperation",
    ]);
    expect(adapter.findOperation).toHaveBeenCalledWith({ tx, companyId: 3, idempotencyKey: "rev-1" });
    expect(adapter.lockVoucher).toHaveBeenCalledWith({ tx, companyId: 3, voucherId: 10 });
    expect(adapter.createReversal).toHaveBeenCalledWith({
      tx,
      original: snapshot(10),
      reversalDate: "2026-10-20",
      reason: "Wrong account",
      actor: { userId: "u1" },
      source,
      entries: [
        { ledgerAccountId: 1, debitAmount: "0", creditAmount: "100.5", narration: "Reversal: Rent" },
        { customerId: 9, debitAmount: "100.5", creditAmount: "0", narration: "Reversal of JV-10" },
      ],
    });
    expect(adapter.reverseLinkedEffects).toHaveBeenCalledWith({
      tx,
      original: snapshot(10),
      reversal: snapshot(11),
      actor: { userId: "u1" },
      reason: "Wrong account",
    });
    expect(adapter.markReversed).toHaveBeenCalledWith({ tx, originalVoucherId: 10, reversalVoucherId: 11 });
    expect(adapter.recordOperation).toHaveBeenCalledWith({
      tx,
      companyId: 3,
      idempotencyKey: "rev-1",
      operation: "REVERSE",
      result,
      actor: { userId: "u1" },
      reason: "Wrong account",
    });
  });

  it("replays a recorded operation without touching the voucher", async () => {
    adapter.findOperation.mockResolvedValue({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      state: "REVERSED",
      idempotent: false,
    });
    await expect(reverseVoucherTx(adapter, request({ actor: undefined }))).resolves.toEqual({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      state: "REVERSED",
      idempotent: true,
    });
    expect(adapter.lockVoucher).not.toHaveBeenCalled();
    expect(adapter.createReversal).not.toHaveBeenCalled();
  });

  it("rejects recorded replay evidence for a different voucher or operation", async () => {
    const existing: LifecycleResult = {
      originalVoucherId: 10,
      reversalVoucherId: 11,
      state: "REVERSED",
      idempotent: false,
    };
    const overrides: Partial<LifecycleResult>[] = [
      { originalVoucherId: 99 },
      { reversalVoucherId: 10 },
      { reversalVoucherId: 0 },
      { state: "REPLACED", replacementVoucherId: 12 },
      { replacementVoucherId: 12 },
    ];
    for (const over of overrides) {
      adapter.findOperation.mockResolvedValueOnce({ ...existing, ...over });
      expect((await lifecycleError(reverseVoucherTx(adapter, request()))).code).toBe(
        "VOUCHER_LIFECYCLE_REPLAY_MISMATCH"
      );
    }
    expect(adapter.lockVoucher).not.toHaveBeenCalled();
    expect(adapter.createReversal).not.toHaveBeenCalled();
  });

  it("rejects cross-company or wrong-original snapshots before posting", async () => {
    for (const original of [snapshot(10, { companyId: 9 }), snapshot(99)]) {
      adapter.lockVoucher.mockResolvedValueOnce(original);
      expect((await lifecycleError(reverseVoucherTx(adapter, request()))).code).toBe(
        "VOUCHER_LIFECYCLE_ORIGINAL_MISMATCH"
      );
    }
    expect(adapter.createReversal).not.toHaveBeenCalled();
  });

  it("refuses a mismatched created reversal before linked effects and lifecycle recording", async () => {
    for (const reversal of [snapshot(11, { companyId: 9 }), snapshot(10), snapshot(0)]) {
      adapter.createReversal.mockResolvedValueOnce(reversal);
      expect((await lifecycleError(reverseVoucherTx(adapter, request()))).code).toBe(
        "VOUCHER_LIFECYCLE_RESULT_MISMATCH"
      );
    }
    expect(adapter.reverseLinkedEffects).not.toHaveBeenCalled();
    expect(adapter.markReversed).not.toHaveBeenCalled();
    expect(adapter.recordOperation).not.toHaveBeenCalled();
  });

  it("uses an empty actor when none is given", async () => {
    await reverseVoucherTx(adapter, request({ actor: undefined }));
    expect(adapter.createReversal.mock.calls[0][0].actor).toEqual({});
    expect(adapter.recordOperation.mock.calls[0][0].actor).toEqual({});
  });

  it("requires a reason, date, key and a valid target", async () => {
    for (const [over, message] of [
      [{ reason: "  " }, "reason is required"],
      [{ reason: null }, "reason is required"],
      [{ reversalDate: "" }, "reversalDate is required"],
      [{ idempotencyKey: undefined }, "idempotencyKey is required"],
    ] as const) {
      const error = await lifecycleError(reverseVoucherTx(adapter, request(over)));
      expect(error).toMatchObject({ code: "VOUCHER_LIFECYCLE_INPUT_REQUIRED", message });
    }
    for (const over of [
      { companyId: 0 },
      { companyId: 1.5 },
      { voucherId: 2.5 },
      { voucherId: 0 },
      { voucherId: -1 },
    ]) {
      expect((await lifecycleError(reverseVoucherTx(adapter, request(over)))).code).toBe(
        "VOUCHER_LIFECYCLE_TARGET_INVALID"
      );
    }
    expect(adapter.findOperation).not.toHaveBeenCalled();
  });

  it("refuses a missing, already reversed or replaced voucher", async () => {
    adapter.lockVoucher.mockResolvedValueOnce(null);
    expect((await lifecycleError(reverseVoucherTx(adapter, request()))).code).toBe("VOUCHER_NOT_FOUND");
    for (const over of [
      { lifecycleState: "REVERSED" as const },
      { lifecycleState: "REPLACED" as const },
      { reversalVoucherId: 4 },
    ]) {
      adapter.lockVoucher.mockResolvedValueOnce(snapshot(10, over));
      expect((await lifecycleError(reverseVoucherTx(adapter, request()))).code).toBe("VOUCHER_ALREADY_REVERSED");
    }
    adapter.lockVoucher.mockResolvedValueOnce(snapshot(10, { lifecycleState: "POSTED", reversalVoucherId: null }));
    await expect(reverseVoucherTx(adapter, request())).resolves.toMatchObject({ state: "REVERSED" });
    expect(adapter.createReversal).toHaveBeenCalledTimes(1);
  });

  it("refuses negative or non-numeric line amounts before posting anything", async () => {
    for (const entry of [
      { debitAmount: "-1", creditAmount: "0" },
      { debitAmount: "0", creditAmount: "-0.01" },
      { debitAmount: "Infinity", creditAmount: "0" },
      { debitAmount: "0", creditAmount: "NaN" },
      { debitAmount: "invalid", creditAmount: "0" },
    ]) {
      const original = snapshot(10);
      original.entries = [original.entries[0], entry];
      adapter.lockVoucher.mockResolvedValueOnce(original);
      const error = await lifecycleError(reverseVoucherTx(adapter, request()));
      expect(error).toMatchObject({
        code: "VOUCHER_REVERSAL_AMOUNT_INVALID",
        message: "Entry 2 has an invalid amount",
      });
    }
    expect(adapter.createReversal).not.toHaveBeenCalled();
  });
});

describe("replaceVoucherTx", () => {
  it("reverses the original, posts the replacement and links all three", async () => {
    const payload = { lines: [] };
    const req = replaceRequest(payload, { idempotencyKey: "rep-1" });
    const result = await replaceVoucherTx(adapter, req);
    expect(result).toEqual({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      replacementVoucherId: 12,
      state: "REPLACED",
      idempotent: false,
    });
    expect(calls).toEqual([
      "findOperation",
      "lockVoucher",
      "createReversal",
      "reverseLinkedEffects",
      "createReplacement",
      "markReversed",
      "recordOperation",
    ]);
    expect(adapter.createReplacement).toHaveBeenCalledWith({
      tx,
      original: snapshot(10),
      reversal: snapshot(11),
      request: req,
    });
    expect(adapter.markReversed).toHaveBeenCalledWith({
      tx,
      originalVoucherId: 10,
      reversalVoucherId: 11,
      replacementVoucherId: 12,
    });
    expect(adapter.recordOperation).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "REPLACE", idempotencyKey: "rep-1", result })
    );
    expect(adapter.createReversal.mock.calls[0][0].entries[0]).toMatchObject({ creditAmount: "100.5" });
  });

  it("rejects a reversal replay on the replacement path and refuses reused replacement IDs", async () => {
    const req = replaceRequest({});
    adapter.findOperation.mockResolvedValueOnce({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      state: "REVERSED",
      idempotent: false,
    });
    expect((await lifecycleError(replaceVoucherTx(adapter, req))).code).toBe("VOUCHER_LIFECYCLE_REPLAY_MISMATCH");

    adapter.createReplacement.mockResolvedValueOnce(snapshot(11));
    expect((await lifecycleError(replaceVoucherTx(adapter, req))).code).toBe("VOUCHER_LIFECYCLE_RESULT_MISMATCH");
    expect(adapter.markReversed).not.toHaveBeenCalled();
    expect(adapter.recordOperation).not.toHaveBeenCalled();
  });

  it("replays a recorded replacement and needs a replacement adapter", async () => {
    adapter.findOperation.mockResolvedValue({
      originalVoucherId: 10,
      reversalVoucherId: 11,
      replacementVoucherId: 12,
      state: "REPLACED",
      idempotent: false,
    });
    await expect(replaceVoucherTx(adapter, replaceRequest({}, { actor: undefined }))).resolves.toMatchObject({
      idempotent: true,
      replacementVoucherId: 12,
    });
    expect(adapter.createReplacement).not.toHaveBeenCalled();

    adapter.findOperation.mockResolvedValue(null);
    await replaceVoucherTx(adapter, replaceRequest({}, { actor: undefined }));
    expect(adapter.recordOperation.mock.calls[0][0].actor).toEqual({});

    delete (adapter as Partial<VoucherLifecycleAdapter>).createReplacement;
    const error = await lifecycleError(replaceVoucherTx(adapter, replaceRequest({})));
    expect(error).toMatchObject({
      code: "VOUCHER_REPLACEMENT_UNSUPPORTED",
      message: "Replacement adapter is not configured",
    });
  });
});
