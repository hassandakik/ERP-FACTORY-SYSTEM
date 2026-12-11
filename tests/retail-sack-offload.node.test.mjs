import test from "node:test";
import assert from "node:assert/strict";
import { allocateRetailSackCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import { planSackOffload, summarizeSackOffload } from "../server/services/retail/retail-sack-custody/retailSackOffloadPlan.mjs";
import { projectSackOffload, reconcileSackOffload } from "../server/services/retail/retail-sack-custody/retailSackOffloadProjection.mjs";

function source(cost, quantities) {
  const lines = quantities.map((quantity, i) => ({ rowNumber: i + 2, quantity }));
  const allocation = allocateRetailSackCost(cost, lines);
  return {
    locationId: 1,
    quantity: allocation.quantity,
    baseTotal: allocation.totalCost,
    allocation,
    batches: lines.map((l) => ({
      sackId: 7,
      rowNumber: l.rowNumber,
      variantId: l.rowNumber + 100,
      barcode: "B" + l.rowNumber,
      locationId: 1,
      offset: 0,
      quantity: l.quantity,
      status: "receiving",
    })),
  };
}
function apply(sack, plan, dest = 2) {
  return {
    ...sack,
    batches: plan.batches,
    offloadState: {
      destinationLocationId: dest,
      sourceAccountId: 10,
      destinationAccountId: 11,
      quantity: plan.cumulativeQuantity,
      exactValue: plan.cumulativeValue,
      bookedValue: plan.cumulativeBookedValue,
    },
  };
}
test("200 pieces, partial 80 then full 120, preserve source references and total", () => {
  const s = source("200", [150, 50]);
  const first = planSackOffload(7, s, 2, { mode: "partial", lines: [{ variantId: 102, quantity: 80 }] });
  assert.equal(first.movedQuantity, 80);
  assert.equal(first.movedValue, "80.000000");
  assert.equal(first.remainingQuantity, 120);
  assert.equal(first.remainingValue, "120.000000");
  assert.equal(first.bookedValue, "80.00");
  assert.equal(s.batches[0].quantity, 150);
  assert.deepEqual(
    first.batches.map((r) => [r.offset, r.quantity, r.locationId, r.status]),
    [
      [0, 80, 2, "available"],
      [80, 70, 1, "receiving"],
      [0, 50, 1, "receiving"],
    ]
  );
  const next = planSackOffload(7, apply(s, first), 2, { mode: "all" });
  assert.equal(next.movedQuantity, 120);
  assert.equal(next.movedValue, "120.000000");
  assert.equal(next.cumulativeBookedValue, "200.00");
  assert.equal(next.remainingQuantity, 0);
  assert.equal(next.remainingValue, "0.000000");
  assert.ok(next.batches.every((r) => r.sackId === 7 && r.locationId === 2 && r.status === "available"));
  assert.equal(summarizeSackOffload(7, apply(s, next)).priorQuantity, 200);
  assert.throws(() => planSackOffload(7, apply(s, next), 2, { mode: "all" }), /No receiving/);
});
test("cumulative rounding for $1 across three separate physical transfers", () => {
  let s = source("1", [3]);
  const booked = [],
    values = [];
  for (let i = 0; i < 3; i++) {
    const p = planSackOffload(7, s, 2, { mode: "partial", lines: [{ variantId: 102, quantity: 1 }] });
    booked.push(p.bookedValue);
    values.push(p.movedValue);
    s = apply(s, p);
  }
  assert.deepEqual(booked, ["0.33", "0.34", "0.33"]);
  assert.deepEqual(values, ["0.333334", "0.333333", "0.333333"]);
  assert.equal(s.offloadState.bookedValue, "1.00");
  assert.equal(s.offloadState.exactValue, "1.000000");
});
test("refuse oversell, duplicate selection, stale history and destination changes", () => {
  const s = source("100", [5]);
  for (const lines of [
    [{ variantId: 102, quantity: 6 }],
    [{ variantId: 102, quantity: 0 }],
    [
      { variantId: 102, quantity: 1 },
      { variantId: 102, quantity: 1 },
    ],
    [{ variantId: 999, quantity: 1 }],
  ]) {
    assert.throws(() => planSackOffload(7, s, 2, { mode: "partial", lines }));
  }
  assert.throws(() => planSackOffload(7, s, 1, { mode: "all" }), /different destination/);
  const p = planSackOffload(7, s, 2, { mode: "partial", lines: [{ variantId: 102, quantity: 1 }] });
  const after = apply(s, p);
  assert.throws(() => planSackOffload(7, after, 3, { mode: "all" }), /main offload destination/);
  assert.throws(() => summarizeSackOffload(7, { ...after, offloadState: undefined }), /history is missing/);
  assert.throws(
    () => summarizeSackOffload(7, { ...after, offloadState: { ...after.offloadState, exactValue: "0.000000" } }),
    /history does not reconcile/
  );
});
test("move exact allocated cost instead of aggregate average; stock and combined value preserved", () => {
  const p = projectSackOffload(
    { quantity: "200.000000", averageCost: "1.000000" },
    { quantity: "10.000000", averageCost: "2.000000" },
    80,
    "80.000000"
  );
  assert.equal(p.source.quantity, "120.000000");
  assert.equal(p.destination.quantity, "90.000000");
  assert.equal(p.destination.averageCost, "1.111111");
  assert.equal(reconcileSackOffload([p], "80.000000").combinedDelta, "-0.000010000000");
  const mixed = projectSackOffload({ quantity: "10", averageCost: "3" }, { quantity: "0", averageCost: "0" }, 5, "10");
  assert.equal(mixed.source.averageCost, "4.000000");
  assert.equal(mixed.destination.averageCost, "2.000000");
  assert.equal(reconcileSackOffload([mixed], "10").combinedDelta, "0.000000000000");
});
test("fractional aggregate quantities and last micro-cent residual are handled exactly", () => {
  const p = projectSackOffload(
    { quantity: "1.500000", averageCost: "2" },
    { quantity: "0.500000", averageCost: "2" },
    1,
    "2"
  );
  assert.equal(p.source.quantity, "0.500000");
  assert.equal(p.destination.quantity, "1.500000");
  assert.equal(reconcileSackOffload([p], "2").combinedDelta, "0.000000000000");
  const last = projectSackOffload(
    { quantity: "1", averageCost: "0.333332" },
    { quantity: "2", averageCost: "0.333334" },
    1,
    "0.333333"
  );
  assert.equal(last.source.quantity, "0.000000");
  assert.equal(last.source.averageCost, "0.000000");
  assert.doesNotThrow(() => reconcileSackOffload([last], "0.333333"));
});
test("material aggregate discrepancies and impossible quantities fail closed", () => {
  const empty = { quantity: "0", averageCost: "0" };
  assert.throws(() => projectSackOffload({ quantity: "1", averageCost: "1" }, empty, 2, "1"), /Insufficient/);
  assert.throws(() => projectSackOffload({ quantity: "1", averageCost: "1" }, empty, 1, "2"), /disagrees/);
  assert.throws(() => projectSackOffload({ quantity: "1", averageCost: "2" }, empty, 1, "1"), /disagrees/);
  const p = projectSackOffload({ quantity: "100000", averageCost: "0.000001" }, empty, 100000, "0.1");
  assert.throws(() => reconcileSackOffload([p], "0.2"), /cannot reconcile/);
});
test("zero-cost sack still moves all pieces without GL value", () => {
  const s = source("0", [2]),
    p = planSackOffload(7, s, 2, { mode: "all" });
  assert.equal(p.movedQuantity, 2);
  assert.equal(p.bookedValue, "0.00");
  assert.equal(p.remainingQuantity, 0);
  const projected = projectSackOffload(
    { quantity: "2", averageCost: "0" },
    { quantity: "0", averageCost: "0" },
    2,
    p.movedValue
  );
  assert.equal(reconcileSackOffload([projected], "0").combinedDelta, "0.000000000000");
});
