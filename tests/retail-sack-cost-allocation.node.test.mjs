import test from "node:test";
import assert from "node:assert/strict";
import { allocateRetailSackCost, retailSackRangeCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";

test("200 dollars over 200 pieces uses physical quantity", () => {
  const result = allocateRetailSackCost("200", [
    { rowNumber: 2, quantity: 150 },
    { rowNumber: 3, quantity: 50 },
  ]);
  assert.equal(result.quantity, 200);
  assert.equal(result.unitCostFloor, "1.000000");
  assert.deepEqual(
    result.lines.map((row) => row.totalCost),
    ["150.000000", "50.000000"]
  );
});

test("non-divisible cost is allocated exactly and deterministically", () => {
  const rows = [
    { rowNumber: 3, quantity: 2 },
    { rowNumber: 2, quantity: 1 },
  ];
  const result = allocateRetailSackCost("1", rows);
  assert.deepEqual(result, allocateRetailSackCost("1", [...rows].reverse()));
  assert.deepEqual(
    result.lines.map((row) => row.totalCost),
    ["0.333334", "0.666666"]
  );
});

test("transfers and sales preserve the original micro-unit allocation", () => {
  const [row] = allocateRetailSackCost("1", [{ rowNumber: 2, quantity: 3 }]).lines;
  assert.equal(retailSackRangeCost(row, 0, 1), "0.333334");
  assert.equal(retailSackRangeCost(row, 1, 2), "0.666666");
  assert.equal(retailSackRangeCost(row, 0, 3), "1.000000");
  assert.throws(() => retailSackRangeCost(row, 2, 2));
  assert.throws(() => retailSackRangeCost({ ...row, totalCost: "2.000000" }, 0, 1));
});

test("free sack and sub-micro average reconcile", () => {
  const rows = [{ rowNumber: 2, quantity: 3 }];
  assert.equal(allocateRetailSackCost("0", rows).lines[0].totalCost, "0.000000");
  assert.equal(allocateRetailSackCost("0.000001", rows).lines[0].higherCostQuantity, 1);
});

test("invalid quantities, duplicate rows, and unsupported amounts fail closed", () => {
  const row = { rowNumber: 2, quantity: 1 };
  for (const value of ["-1", "NaN", "1e3", "1.0000001", "100000000000000"]) {
    assert.throws(() => allocateRetailSackCost(value, [row]));
  }
  for (const lines of [[], [row, row], [{ ...row, quantity: 0 }], [{ ...row, quantity: 1.2 }]]) {
    assert.throws(() => allocateRetailSackCost("1", lines));
  }
});

test("a sack can accumulate more rows than one supplier import", () => {
  const rows = Array.from({ length: 5001 }, (_, index) => ({ rowNumber: index + 2, quantity: 1 }));
  const result = allocateRetailSackCost("5001", rows);
  assert.equal(result.quantity, 5001);
  assert.equal(result.lines.length, 5001);
  assert.equal(result.unitCostFloor, "1.000000");
});
