import test from "node:test";
import assert from "node:assert/strict";
import {
  projectSackReceipt as project,
  reconcileSackReceipt as reconcile,
} from "../server/services/retail/retail-sack-custody/retailSackReceiptProjection.mjs";
test("200 dollars / 200 pieces and weighted pre-existing inventory", () => {
  const a = project("0", "0", 150, "150"),
    b = project("0", "0", 50, "50");
  assert.deepEqual(a, { quantity: "150.000000", averageCost: "1.000000", valueDelta: "150.000000000000" });
  assert.equal(reconcile([a.valueDelta, b.valueDelta], "200").bookedValue, "200.00");
  const c = project("10", "2", 10, "10");
  assert.equal(c.averageCost, "1.500000");
  assert.equal(c.valueDelta, "10.000000000000");
});
test("fractional legacy quantities are preserved without float conversion", () => {
  const a = project("0.5", "2", 1, "2");
  assert.equal(a.quantity, "1.500000");
  assert.equal(a.averageCost, "2.000000");
  assert.equal(a.valueDelta, "2.000000000000");
});
test("rounding that changes booked cents is rejected instead of inventing inventory", () => {
  const a = project("0", "0", 100000, "0.01");
  assert.equal(a.averageCost, "0.000000");
  assert.throws(() => reconcile([a.valueDelta], "0.01"), /cannot reconcile/);
  const b = project("0", "0", 3, "1");
  assert.equal(reconcile([b.valueDelta], "1").bookedValue, "1.00");
});
test("invalid, negative, overprecision and overflow quantities are rejected", () => {
  assert.throws(() => project("-1", "0", 2, "1"));
  assert.throws(() => project("1", "0", 0, "1"));
  assert.throws(() => project("1.0000001", "0", 1, "1"));
  assert.throws(() => project("99999999999999.999999", "1", 1, "1"), /precision/);
  assert.throws(() => reconcile(["not a decimal"], "1"));
});
