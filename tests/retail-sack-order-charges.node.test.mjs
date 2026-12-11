import assert from "node:assert/strict";
import { test } from "node:test";
import { allocateFactorySackOrderCharge } from "../server/services/retail/retail-sack-custody/allocateFactorySackTrip.mjs";
import { assertSackSourceReplay } from "../server/services/retail/retail-sack-custody/retailSackSourceIdentity.mjs";
test("one finalized loading charge is weighted across all trucks, independent of arrival order", () => {
  const b = [
    { baleId: 12, lineTotal: "2.00" },
    { baleId: 3, lineTotal: "3.00" },
    { baleId: 7, lineTotal: "1.00" },
  ];
  const shares = [
    [3, "0.50"],
    [7, "0.17"],
    [12, "0.34"],
  ];
  assert.deepEqual([...allocateFactorySackOrderCharge("1.01", b)], shares);
  assert.deepEqual([...allocateFactorySackOrderCharge("1.01", b.reverse())], shares);
  assert.deepEqual(
    [
      ...allocateFactorySackOrderCharge(
        "0.02",
        b.map((v) => ({ ...v, lineTotal: "0.00" }))
      ),
    ],
    [
      [3, "0.00"],
      [7, "0.01"],
      [12, "0.01"],
    ]
  );
  assert.throws(() => allocateFactorySackOrderCharge("1.01", [b[0], b[0]]), /membership/);
});
test("an equal-valued charge backed by a different invoice cannot replay a physical claim", () => {
  const prior = {
    goodsCost: "10.00",
    payableCost: "11.00",
    billableChargeCost: "1.00",
    orderChargeCost: "1.00",
    orderChargeFingerprint: "a".repeat(64),
  };
  assert.doesNotThrow(() => assertSackSourceReplay(prior, { ...prior }));
  assert.throws(
    () => assertSackSourceReplay(prior, { ...prior, orderChargeFingerprint: "b".repeat(64) }),
    /different receipt evidence/
  );
  assert.throws(
    () => assertSackSourceReplay(prior, { ...prior, orderChargeCost: "0.00" }),
    /different receipt evidence/
  );
});
