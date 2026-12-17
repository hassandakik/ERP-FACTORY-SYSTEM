import { describe, expect, it } from "vitest";
import {
  assertReversedLinkedReceiptDownstreamActivity,
  type LinkedReceiptDownstreamMovement,
} from "../server/services/intercompany/assertReversedLinkedReceiptDownstreamActivity";

const input = { receiptId: 42, businessDay: "2026-12-17" };
const original: LinkedReceiptDownstreamMovement = {
  stockItemId: 7,
  receiptMovementId: 100,
  id: 101,
  reversalOfMovementId: null,
  quantityDelta: "2.000000",
  unitCost: "5.250000",
  movementKind: "adjustment",
  sourceType: "stock-adjustment",
  sourceId: "adj-1",
  date: input.businessDay,
};
const inverse: LinkedReceiptDownstreamMovement = {
  ...original,
  id: 102,
  reversalOfMovementId: 101,
  quantityDelta: "-2.000000",
  movementKind: "reversal",
  sourceType: "stock-adjustment-reversal",
};

describe("reviewed periodic linked offload reversal activity", () => {
  it("accepts a later adjustment only when its exact canonical inverse is present", () => {
    expect(() => assertReversedLinkedReceiptDownstreamActivity([original, inverse], input)).not.toThrow();
  });

  it("accepts the receipt's own same-day hold and restore movements", () => {
    const hold = {
      ...original,
      id: 101,
      sourceType: "intercompany-periodic-stock-hold",
      sourceId: String(input.receiptId),
      quantityDelta: "-2.000000",
    };
    const restore = {
      ...original,
      id: 102,
      sourceType: "intercompany-periodic-stock-hold-restore",
      sourceId: String(input.receiptId),
    };
    expect(() => assertReversedLinkedReceiptDownstreamActivity([hold, restore], input)).not.toThrow();
  });

  it("rejects an unpaired adjustment, even if the current inventory image might appear unchanged", () => {
    expect(() => assertReversedLinkedReceiptDownstreamActivity([original], input)).toThrow(/fully reversed/);
  });

  it("rejects an inverse with a different cost or quantity", () => {
    expect(() =>
      assertReversedLinkedReceiptDownstreamActivity(
        [original, { ...inverse, unitCost: "5.260000" }],
        input
      )
    ).toThrow();
    expect(() =>
      assertReversedLinkedReceiptDownstreamActivity(
        [original, { ...inverse, quantityDelta: "-1.999000" }],
        input
      )
    ).toThrow();
  });

  it("rejects cross-day activity and non-adjustment movement classes", () => {
    expect(() =>
      assertReversedLinkedReceiptDownstreamActivity(
        [original, { ...inverse, date: "2026-12-16" }],
        input
      )
    ).toThrow();
    expect(() =>
      assertReversedLinkedReceiptDownstreamActivity(
        [{ ...original, movementKind: "transfer" }, inverse],
        input
      )
    ).toThrow();
  });

  it("rejects duplicated or orphaned inverse records", () => {
    expect(() =>
      assertReversedLinkedReceiptDownstreamActivity([original, inverse, { ...inverse, id: 103 }], input)
    ).toThrow();
  });
});
