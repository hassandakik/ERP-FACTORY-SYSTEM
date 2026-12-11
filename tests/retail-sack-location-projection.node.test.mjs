import test from "node:test";
import assert from "node:assert/strict";
import { allocateRetailSackCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import { projectSackLocationInventory as project } from "../server/services/retail/retail-sack-custody/retailSackLocationProjection.mjs";
import { transitionRetailSackRanges as move } from "../server/services/retail/retailSackRangeTransitions.mjs";

function sack(id, cost, quantity, location = 1, name = "Shirt") {
  const item = {
    rowNumber: 2,
    quantity,
    name,
    brand: "Brand",
    category: "Clothing",
    size: "M",
    color: "Blue",
    sku: "SHIRT",
  };
  return {
    sackId: id,
    sackReference: "B-" + id,
    sackCode: "SACK-ID-" + id,
    supplierId: id,
    receivedDate: "2026-12-03",
    version: 1,
    locationId: location,
    contents: [item],
    allocation: allocateRetailSackCost(cost, [item]),
    batches: [
      {
        sackId: id,
        rowNumber: 2,
        variantId: 9,
        barcode: "2000000000001",
        locationId: location,
        offset: 0,
        quantity,
        status: "receiving",
      },
    ],
  };
}
test("same variant from two sacks never combines quantities or cost", () => {
  const a = sack(1, "200", 200),
    b = sack(2, "150", 50);
  const all = project([a, b], { status: "remaining" });
  assert.equal(all.total, 2);
  assert.equal(all.summary.remainingQuantity, 250);
  assert.equal(all.summary.remainingValue, "350.000000");
  const one = project([a, b], { sackReference: "b-1", status: "remaining" });
  assert.equal(one.total, 1);
  assert.equal(one.summary.remainingQuantity, 200);
  assert.equal(one.rows[0].averageCost, "1.000000");
  const two = project([a, b], { sackReference: "SACK-ID-2" });
  assert.equal(two.rows[0].remainingQuantity, 50);
  assert.equal(two.rows[0].averageCost, "3.000000");
});
test("partial offload and sales preserve original sack and current location", () => {
  const a = sack(1, "200", 200);
  a.batches = move(a.batches, {
    type: "offload",
    sackId: 1,
    variantId: 9,
    locationId: 1,
    toLocationId: 2,
    quantity: 120,
  }).ranges;
  a.batches = move(a.batches, {
    type: "sale",
    sackId: 1,
    variantId: 9,
    locationId: 2,
    quantity: 20,
    saleItemId: 5,
  }).ranges;
  const current = project([a], { status: "remaining" });
  assert.equal(current.summary.receivingQuantity, 80);
  assert.equal(current.summary.availableQuantity, 100);
  assert.equal(current.summary.remainingValue, "180.000000");
  const main = project([a], { locationId: 2, status: "available" });
  assert.equal(main.total, 1);
  assert.equal(main.rows[0].originalLocationId, 1);
  assert.equal(main.rows[0].locationId, 2);
  assert.equal(main.rows[0].remainingQuantity, 100);
  assert.equal(main.rows[0].sackReference, "B-1");
  const historical = project([a], { status: "sold" });
  assert.equal(historical.summary.soldQuantity, 20);
  assert.equal(historical.summary.remainingQuantity, 0);
  assert.equal(historical.rows[0].remainingValue, "0.000000");
  assert.equal(historical.rows[0].value, "20.000000");
});
test("micro-unit remainder follows exact pieces and full totals precede pagination", () => {
  const a = sack(1, "1", 3);
  a.batches = move(a.batches, { type: "offload", variantId: 9, locationId: 1, toLocationId: 2, quantity: 1 }).ranges;
  const p = project([a], { status: "remaining", limit: 1 });
  assert.equal(p.total, 2);
  assert.equal(p.nextOffset, 1);
  assert.equal(p.summary.remainingValue, "1.000000");
  assert.equal(p.summary.receivingValue, "0.666666");
  assert.equal(p.summary.availableValue, "0.333334");
  const next = project([a], { status: "remaining", limit: 1, offset: 1 });
  assert.equal(next.nextOffset, null);
  assert.equal(next.summary.remainingValue, "1.000000");
});
test("filters combine and fully exhausted sacks remain searchable in history", () => {
  const a = sack(1, "10", 10),
    b = sack(2, "30", 10, 2, "Trousers");
  a.batches = move(a.batches, { type: "offload", variantId: 9, locationId: 1, toLocationId: 2, quantity: 10 }).ranges;
  a.batches = move(a.batches, { type: "discard", variantId: 9, locationId: 2, quantity: 10 }).ranges;
  assert.equal(project([a, b], { sackId: 1, status: "remaining" }).total, 0);
  const history = project([a, b], {
    sackId: 1,
    status: "all",
    locationId: 2,
    category: "clothing",
    search: "shirt",
    brand: "brand",
    size: "m",
    color: "blue",
  });
  assert.equal(history.total, 1);
  assert.equal(history.summary.discardedQuantity, 10);
  assert.equal(history.summary.remainingValue, "0.000000");
  assert.deepEqual(history.facets.category, ["Clothing"]);
  assert.equal(project([a, b], { sackId: 1, supplierId: 2, status: "all" }).total, 0);
  assert.equal(project([a, b], { status: "all", search: "no match" }).total, 0);
});
test("duplicate source or missing original line fails closed", () => {
  const a = sack(1, "200", 200);
  assert.throws(() => project([a, a]), /Duplicate sack/);
  assert.throws(() => project([{ ...a, contents: [] }]), /identity mismatch/);
  assert.throws(() => project([{ ...a, contents: [{ ...a.contents[0], quantity: 199 }] }]), /Missing original/);
});
