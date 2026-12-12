import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateSackPayment,
  sackPaymentMoney,
  sackPaymentCents,
} from "../server/services/retail/retail-sack-custody/factorySackPaymentModel.mjs";
test("partial and full allocations conserve receipt cents across subsequent payments", () => {
  const opening = { 7: "100.01", 8: "0.99" };
  const after = allocateSackPayment(
    "50.50",
    [
      { receiptId: 7, amount: "50.00" },
      { receiptId: 8, amount: "0.50" },
    ],
    opening
  );
  assert.deepEqual(after, { 7: "50.01", 8: "0.49" });
  assert.deepEqual(
    allocateSackPayment(
      "50.50",
      [
        { receiptId: 7, amount: "50.01" },
        { receiptId: 8, amount: "0.49" },
      ],
      after
    ),
    { 7: "0.00", 8: "0.00" }
  );
  assert.deepEqual(opening, { 7: "100.01", 8: "0.99" });
});
test("reject cross-trip, duplicate, excessive, short, unconfirmed and imprecise allocations", () => {
  for (const [total, lines] of [
    [
      "2",
      [
        [1, "1"],
        [1, "1"],
      ],
    ],
    ["2", [[2, "2"]]],
    ["3", [[1, "3"]]],
    ["2", [[1, "1"]]],
    ["0", []],
    ["0.001", [[1, "0.001"]]],
    ["-2", [[1, "-2"]]],
  ])
    assert.throws(() =>
      allocateSackPayment(
        total,
        lines.map(([receiptId, amount]) => ({ receiptId, amount })),
        { 1: "2.00" }
      )
    );
  const max = "9999999999999.99";
  assert.equal(sackPaymentMoney(sackPaymentCents(max)), max);
});
