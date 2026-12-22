/**
 * State guards for holding and restoring a linked intercompany receipt
 * (server/services/intercompany/holdLinkedReceiptState.ts): who may hold it,
 * whether the receipt is still the version the user saw, and which lifecycle
 * states a periodic stock hold may start from or be restored to.
 */
import { describe, expect, it } from "vitest";
import {
  assertHoldReason,
  assertHoldStateCurrent,
  assertRestorableHold,
  holdBasics,
  suspendHoldAllowed,
  type Current,
} from "../server/services/intercompany/holdLinkedReceiptState";
import { LinkedReceiptCorrectionBlocked } from "../server/services/intercompany/LinkedReceiptCorrectionBlocked";

const current = (overrides: Partial<Current> = {}): Current => ({
  tradeId: 7,
  relationshipId: 2,
  sourceCompanyId: 1,
  containerId: 30,
  originalPostingDate: "2026-11-01",
  locationId: 4,
  basis: "periodic",
  state: "active",
  version: 1,
  hold: false,
  postingDate: null,
  heldPostingDate: null,
  localChargeVoucherId: null,
  chargeGeneration: null,
  chargedExcelReceipt: false,
  heldOptionalVoucherIds: null,
  stockHold: null,
  ...overrides,
});
const actor = { userId: "u1", reason: "Wrong container" };
const input = { companyId: 3, receiptId: 9, expectedVersion: 1, actor };
const stockInput = { companyId: 3, receiptId: 9, day: "2026-12-01", version: 2, locationId: 4, actor };

describe("assertHoldReason", () => {
  it("requires a user and a reason of 3 to 1000 characters", () => {
    expect(() => assertHoldReason(actor)).not.toThrow();
    expect(() => assertHoldReason({ userId: " ", reason: "Wrong container" })).toThrow("A reason is required");
    expect(() => assertHoldReason({ userId: "u1", reason: " ab " })).toThrow("A reason is required");
    expect(() => assertHoldReason({ userId: "u1", reason: "x".repeat(1001) })).toThrow("A reason is required");
  });
});

describe("assertHoldStateCurrent", () => {
  it("accepts the version and posting date the user saw", () => {
    expect(() => assertHoldStateCurrent(current(), { ...input, expectedPostingDate: "2026-11-01" })).not.toThrow();
    expect(() =>
      assertHoldStateCurrent(current({ heldPostingDate: "2026-11-05" }), {
        ...input,
        expectedPostingDate: "2026-11-05",
      })
    ).not.toThrow();
  });

  it("refuses capitalised charges, a newer version or a moved posting date", () => {
    expect(() => assertHoldStateCurrent(current({ chargedExcelReceipt: true }), input)).toThrow(
      /capitalized local charges/
    );
    expect(() => assertHoldStateCurrent(current({ version: 2 }), input)).toThrow(/Linked receipt changed/);
    expect(() =>
      assertHoldStateCurrent(current({ postingDate: "2026-11-03" }), { ...input, expectedPostingDate: "2026-11-01" })
    ).toThrow(LinkedReceiptCorrectionBlocked);
  });
});

describe("holdBasics", () => {
  it("builds the stock input only for a business date and keeps valid prior held voucher ids", () => {
    const withDay = holdBasics(
      { ...input, businessDate: "2026-12-01" },
      current({ heldOptionalVoucherIds: [5, "6", 0, -1, "x"] }),
      2
    );
    expect(withDay.stockInput).toEqual(stockInput);
    expect(withDay.priorHeldIds).toEqual([5, 6]);
    expect(withDay.base).toMatchObject({
      mode: "hold",
      version: 2,
      receiptId: 9,
      tradeId: 7,
      reason: "Wrong container",
    });
    const withoutDay = holdBasics(input, current(), 2);
    expect(withoutDay).toMatchObject({ stockInput: null, priorHeldIds: [] });
  });
});

describe("suspendHoldAllowed", () => {
  it("suspends an active non-periodic receipt without a stock day", () => {
    expect(suspendHoldAllowed(current(), false, null, false)).toBe(false);
  });

  it("completes an old periodic hold that has not held stock yet", () => {
    expect(suspendHoldAllowed(current({ state: "suspended", hold: true, version: 3 }), true, stockInput, false)).toBe(
      true
    );
  });

  it("refuses an already suspended receipt", () => {
    expect(() => suspendHoldAllowed(current({ state: "suspended" }), false, null, false)).toThrow(/already suspended/);
    expect(() => suspendHoldAllowed(current({ state: "suspended", hold: true }), true, stockInput, true)).toThrow(
      /already suspended/
    );
  });

  it("requires a stock day and a compatible lifecycle for periodic receipts", () => {
    expect(() => suspendHoldAllowed(current(), true, null, false)).toThrow(/stock-hold date/);
    expect(() => suspendHoldAllowed(current({ version: 2 }), true, stockInput, false)).toThrow(/stock-hold date/);
    expect(suspendHoldAllowed(current({ version: 2, hold: true }), true, stockInput, false)).toBe(false);
  });
});

describe("assertRestorableHold", () => {
  const held = (overrides: Partial<Current> = {}) =>
    current({ state: "suspended", hold: true, heldPostingDate: "2026-11-01", ...overrides });

  it("restores a held receipt and its archived periodic stock", () => {
    expect(() => assertRestorableHold(held(), false, null, false)).not.toThrow();
    const archived = held({ stockHold: { stockApplied: true, stockDay: "2026-12-01", stock: [] } });
    expect(() => assertRestorableHold(archived, true, stockInput, true)).not.toThrow();
  });

  it("refuses a receipt that is not on hold", () => {
    for (const overrides of [{ state: "active" as const }, { hold: false }, { heldPostingDate: null }]) {
      expect(() => assertRestorableHold(held(overrides), false, null, false)).toThrow(/not on hold/);
    }
  });

  it("refuses an archived stock hold that cannot be restored exactly", () => {
    const archived = held({ stockHold: { stockDay: "2026-12-01", stock: [] } });
    expect(() => assertRestorableHold(archived, false, stockInput, true)).toThrow(/cannot be restored/);
    expect(() => assertRestorableHold(archived, true, null, true)).toThrow(/cannot be restored/);
    expect(() => assertRestorableHold(held(), true, stockInput, true)).toThrow(/cannot be restored/);
    expect(() => assertRestorableHold(held({ stockHold: { stockDay: "2026-12-01" } }), true, stockInput, true)).toThrow(
      /cannot be restored/
    );
  });
});
