import test from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
const { rentPaid, guaranteePaid } = await tsImport(
  "../client/src/pages/properties/property-rental/paidStatus.ts",
  import.meta.url
);
test("Zero due needs actual posted rent", () => {
  const u = { contract: {}, totalPaid: 310000, outstanding: 0 };
  assert.ok(rentPaid(u));
  for (const override of [
    { totalPaid: 0 },
    { outstanding: 10 },
    { outstanding: null },
    { contract: null },
    { isInternalLeaseProjection: true },
  ])
    assert.equal(rentPaid({ ...u, ...override }), false);
});
test("Guarantee is independent of rent and needs the full native posting", () => {
  const c = { guaranteePostedToStatement: true, guaranteePostedAmount: "620000", guaranteeAmount: "620000.00" };
  assert.ok(guaranteePaid(c));
  assert.equal(guaranteePaid({ ...c, guaranteePostedToStatement: false }), false);
  assert.equal(guaranteePaid({ ...c, guaranteePostedAmount: "1011.42" }), false);
});
