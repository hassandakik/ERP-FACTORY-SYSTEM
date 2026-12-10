import test from "node:test";
import assert from "node:assert/strict";
import {
  retailSackSourceKey,
  retailSackPairKey,
  assertSackSourceReplay,
} from "../server/services/retail/retail-sack-custody/retailSackSourceIdentity.mjs";
const source = {
  factoryCompanyId: 1,
  retailCompanyId: 2,
  customerId: 3,
  supplierId: 4,
  receivingLocationId: 5,
  orderId: 6,
  dispatchId: 7,
  financialId: 8,
  revision: 1,
  baleId: 9,
  baleReference: "B9",
  sourceScanId: "10",
  sourceFingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  goodsCost: "200.00",
};
test("physical identity is independent of the dispatch revision and destination", () => {
  assert.equal(retailSackSourceKey(1, 9), "retail-sack-source:1:9");
  assert.notEqual(retailSackSourceKey(1, 9), retailSackSourceKey(2, 9));
  assert.throws(() => retailSackSourceKey(0, 9));
  assert.throws(() => retailSackPairKey(1, 3.5));
  assert.equal(retailSackPairKey(1, 3), "retail-sack-pair:1:3");
});
test("replay cannot change source, destination, revision or price", () => {
  assert.doesNotThrow(() => assertSackSourceReplay(source, { ...source }));
  for (const key of Object.keys(source))
    assert.throws(() => assertSackSourceReplay(source, { ...source, [key]: "changed" }));
});

test("uncharged legacy claims replay only against the same payable allocation", () => {
  const uncharged = {
    ...source,
    allocationVersion: 1,
    billableChargeCost: "0.00",
    discountCost: "0.00",
    payableCost: "200.00",
  };
  assert.doesNotThrow(() => assertSackSourceReplay(source, uncharged));
  const charged = { ...uncharged, billableChargeCost: "30.01", discountCost: "10.01", payableCost: "220.00" };
  assert.throws(() => assertSackSourceReplay(source, charged));
  assert.doesNotThrow(() => assertSackSourceReplay(charged, { ...charged }));
  for (const changed of [
    { ...charged, billableChargeCost: "31.01", discountCost: "11.01" },
    { ...charged, payableCost: "220.01" },
    { ...charged, allocationVersion: 2 },
  ])
    assert.throws(() => assertSackSourceReplay(charged, changed));
});
