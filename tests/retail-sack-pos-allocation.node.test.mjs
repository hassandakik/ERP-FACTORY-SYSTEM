import { planSackStockRemoval } from "../server/services/retail/retail-sack-custody/retailSackPosAllocation.mjs";
import { projectStockReceipt } from "../server/services/retail/retail-sack-custody/retailSackReceiptProjection.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  planSackPosSale,
  planSackPosReturn,
  applySackPosRangeChanges,
  bookedSackPieceCost,
} from "../server/services/retail/retail-sack-custody/retailSackPosAllocation.mjs";
function range(sackId, quantity, cost, status = "available", offset = 0) {
  return {
    sackId,
    sackReference: "B" + sackId,
    rowNumber: 2,
    variantId: 1,
    locationId: 2,
    quantity,
    offset,
    status,
    allocation: {
      quantity,
      unitCostFloor: cost,
      higherCostQuantity: 0,
      totalCost: (Number(cost) * quantity).toFixed(6),
    },
  };
}
const one = range(1, 100, "1.000000"),
  two = range(2, 100, "2.000000");
const stock = { quantity: "200.000000", averageCost: "1.500000" };
const resolve = (r) => (r.sackId === 1 ? one.allocation : two.allocation);
test("FIFO consumes original sack costs rather than aggregate average", () => {
  const p = planSackPosSale(stock, [two, one], 1, 2, 120);
  assert.equal(p.exactCost, "140.000000");
  assert.equal(p.quantity, "80.000000");
  assert.equal(p.averageCost, "2.000000");
  assert.equal(p.unitCost, "1.166667");
  assert.deepEqual(
    p.ranges.map((r) => [r.sackId, r.quantity, r.value]),
    [
      [1, 100, "100.000000"],
      [2, 20, "40.000000"],
    ]
  );
});
test("receiving, foreign location, fractional tracked and inconsistent quantity are refused", () => {
  assert.throws(() => planSackPosSale(stock, [one, { ...two, status: "receiving" }], 1, 2, 101), /receiving/);
  assert.throws(() => planSackPosSale(stock, [{ ...one, locationId: 3 }], 1, 2, 1), /location/);
  assert.throws(() => planSackPosSale(stock, [one], 1, 2, 0.5), /whole pieces/);
  assert.throws(() => planSackPosSale({ quantity: "90", averageCost: "1" }, [one], 1, 2, 1), /below/);
  assert.throws(() => planSackPosSale({ quantity: "100", averageCost: "0.1" }, [one], 1, 2, 1), /disagrees/);
});
test("legacy stock remains untracked and consumes its own residual value", () => {
  const p = planSackPosSale({ quantity: "110", averageCost: "2" }, [one], 1, 2, 105);
  assert.equal(p.legacyQuantity, 5);
  assert.equal(p.legacyCost, "60.000000");
  assert.equal(p.exactCost, "160.000000");
  assert.equal(p.averageCost, "12.000000");
  const ret = planSackPosReturn({ ...p, quantity: 105 }, 100, 2, resolve);
  assert.equal(ret.legacyCost, "24.000000");
  assert.equal(ret.ranges.length, 0);
});
test("partial return crosses original sack boundary and never reprices at current cost", () => {
  const p = planSackPosSale(stock, [one, two], 1, 2, 120),
    saved = { ...p, quantity: 120 };
  const ret = planSackPosReturn(saved, 99, 3, resolve);
  assert.equal(ret.exactCost, "5.000000");
  assert.deepEqual(
    ret.ranges.map((r) => [r.sackId, r.offset, r.quantity]),
    [
      [1, 99, 1],
      [2, 0, 2],
    ]
  );
  assert.throws(() => planSackPosReturn(saved, 119, 2, resolve), /quantity/);
  assert.throws(() => planSackPosReturn({ ...saved, exactCost: "139.000000" }, 0, 1, resolve), /total cost/);
});
test("sold ranges persist, partial restock and damaged returns preserve original intervals", () => {
  const p = planSackPosSale(stock, [one, two], 1, 2, 120),
    saved = { ...p, quantity: 120 };
  const sold = applySackPosRangeChanges([one, two], p.ranges, 44, "sale");
  assert.deepEqual(
    sold.map((r) => [r.sackId, r.offset, r.quantity, r.status, r.saleItemId]),
    [
      [1, 0, 100, "sold", 44],
      [2, 0, 20, "sold", 44],
      [2, 20, 80, "available", undefined],
    ]
  );
  const a = planSackPosReturn(saved, 0, 1, resolve);
  const restored = applySackPosRangeChanges(sold, a.ranges, 44, "restock");
  assert.equal(restored[0].status, "available");
  assert.equal(restored[0].saleItemId, undefined);
  const b = planSackPosReturn(saved, 1, 1, resolve);
  const damaged = applySackPosRangeChanges(restored, b.ranges, 44, "discard");
  assert.equal(damaged[1].status, "discarded");
  assert.equal(damaged[1].quantity, 1);
  assert.throws(() => applySackPosRangeChanges(damaged, a.ranges, 44, "restock"), /no longer/);
  assert.throws(() => applySackPosRangeChanges(sold, a.ranges, 45, "restock"), /no longer/);
  assert.equal(one.status, "available");
  assert.equal(sold[0].quantity, 100);
});
test("stable offload cents sum to original cost, independently of sale/return order", () => {
  const line = { quantity: 3, unitCostFloor: "0.333333", higherCostQuantity: 1, totalCost: "1.000000" };
  const r = { ...range(3, 3, "0.333333"), allocation: line };
  const ref = { sackId: 3, sackReference: "B3", rowNumber: 2, variantId: 1, locationId: 2 };
  const pieces = [0, 1, 2].map((offset) => ({
    ...ref,
    offset,
    quantity: 1,
    value: offset === 0 ? "0.333334" : "0.333333",
  }));
  const events = [{ movedRanges: [pieces[0]] }, { movedRanges: [pieces[1]] }, { movedRanges: [pieces[2]] }];
  assert.deepEqual(
    [2, 0, 1].map((i) => bookedSackPieceCost(events, [pieces[i]], () => line)),
    ["0.33", "0.33", "0.34"]
  );
  assert.equal(
    bookedSackPieceCost(events, pieces, () => line),
    "1.00"
  );
  assert.equal(
    bookedSackPieceCost(events, [{ ...ref, offset: 1, quantity: 2, value: "0.666666" }], () => line),
    "0.67"
  );
  const p = planSackPosSale({ quantity: "3", averageCost: "0.333333" }, [r], 1, 2, 3);
  assert.equal(p.exactCost, "1.000000");
});
test("zero-cost sack never falls back to catalog cost", () => {
  const p = planSackPosSale({ quantity: "2", averageCost: "0" }, [range(5, 2, "0")], 1, 2, 1);
  assert.equal(p.exactCost, "0.000000");
  assert.equal(p.unitCost, "0.000000");
  assert.equal(p.legacyQuantity, 0);
});

test("an ordinary transfer takes only whole sack pieces and values fractional legacy units from their own stock", () => {
  const mixed = { quantity: "101.500000", averageCost: "1.014778", exactValue: "103.000000000000" };
  const result = planSackStockRemoval(mixed, [one], 1, 2, 100.25);
  assert.equal(result.ranges[0].quantity, 100);
  assert.equal(result.legacyQuantity, 0.25);
  assert.equal(result.exactCost, "100.500000");
  assert.equal(result.averageCost, "2.000000");
  assert.equal(result.quantity, "1.250000");
  const destination = projectStockReceipt("0", "0", 100.25, result.exactCost, "0");
  assert.equal(destination.quantity, "100.250000");
  assert.equal(destination.valueDelta, "100.500000000000");
  assert.throws(() => planSackStockRemoval({ quantity: "100", averageCost: "1" }, [one], 1, 2, 0.1), /Insufficient/);
});
