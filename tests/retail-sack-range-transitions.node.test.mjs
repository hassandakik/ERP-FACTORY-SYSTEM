import test from "node:test";
import assert from "node:assert/strict";
import { transitionRetailSackRanges as move } from "../server/services/retail/retailSackRangeTransitions.mjs";
const receipt = [
  { sackId: 1, rowNumber: 2, variantId: 10, locationId: 1, offset: 0, quantity: 200, status: "receiving" },
];
const offload = (ranges, quantity) =>
  move(ranges, { type: "offload", variantId: 10, locationId: 1, toLocationId: 2, quantity, sackId: 1 });
test("partial and full offload, sale and return conserve sack provenance", () => {
  const first = offload(receipt, 80);
  assert.equal(first.moved[0].quantity, 80);
  assert.equal(first.ranges[1].quantity, 120);
  assert.equal(receipt[0].quantity, 200);
  const all = offload(first.ranges, 120);
  const sale = move(all.ranges, { type: "sale", variantId: 10, locationId: 2, quantity: 120, saleItemId: 9 });
  assert.equal(
    sale.moved.reduce((a, r) => a + r.quantity, 0),
    120
  );
  assert.equal(
    sale.ranges.filter((r) => r.status === "available").reduce((a, r) => a + r.quantity, 0),
    80
  );
  const returned = move(sale.ranges, { type: "return", variantId: 10, locationId: 2, quantity: 1, saleItemId: 9 });
  assert.equal(returned.moved[0].sackId, 1);
  assert.equal(returned.moved[0].offset, 0);
  assert.equal(returned.moved[0].status, "available");
});
test("pending receiving stock and overselling are refused", () => {
  assert.throws(() => move(receipt, { type: "sale", variantId: 10, locationId: 1, quantity: 1, saleItemId: 1 }));
  const all = offload(receipt, 200);
  assert.throws(() => move(all.ranges, { type: "sale", variantId: 10, locationId: 2, quantity: 201, saleItemId: 1 }));
});
test("FIFO and specific sack selection remain separate", () => {
  const mixed = [
    { ...receipt[0], sackId: 2, locationId: 2, quantity: 2, status: "available" },
    { ...receipt[0], locationId: 2, quantity: 2, status: "available" },
  ];
  const fifo = move(mixed, { type: "sale", variantId: 10, locationId: 2, quantity: 3, saleItemId: 11 });
  assert.deepEqual(
    fifo.moved.map((r) => [r.sackId, r.quantity]),
    [
      [1, 2],
      [2, 1],
    ]
  );
  const specific = move(mixed, { type: "sale", variantId: 10, locationId: 2, quantity: 1, saleItemId: 12, sackId: 2 });
  assert.equal(specific.moved[0].sackId, 2);
  assert.throws(() =>
    move([...mixed, mixed[0]], { type: "sale", variantId: 10, locationId: 2, quantity: 1, saleItemId: 13 })
  );
});
