import { expect, it } from "vitest";
import { assertInitialFreightRevision } from "../server/services/intercompany/historical-linked-trade-edit/lockedFreightRevision";

const today = "2026-12-24";
const plan = {
  changed: ["freight"],
  goodsDelta: "0.00",
  totalDelta: "9029.89",
  before: { freight: "0.00" },
  after: { freight: "9029.89" },
  supplierDelta: "0.00",
  freightDelta: "9029.89",
};
const evidence = {
  version: 3 as const,
  payerBefore: { payer: "supplier", accountId: null },
  payerAfter: { payer: "parent", accountId: 82 },
  confirmedUnpaidFreight: true,
  freightLegs: [{ accountId: 82, amount: "9029.89" }],
};
const valid = { plan, evidence, payerChanged: true };
it("allows only the first positive, explicitly credited freight addition", () => {
  expect(() => assertInitialFreightRevision(valid, false, today, today)).not.toThrow();
});
it("rejects every other change before a revision can be posted", () => {
  for (const input of [
    undefined,
    { ...valid, payerChanged: false },
    { ...valid, plan: { ...plan, before: { freight: "1.00" } } },
    { ...valid, plan: { ...plan, totalDelta: "-9029.89" } },
    { ...valid, plan: { ...plan, supplierDelta: "1.00" } },
    { ...valid, plan: { ...plan, goodsDelta: "1.00" } },
    { ...valid, plan: { ...plan, changed: ["freight", "documentCharges"] } },
    { ...valid, evidence: { ...evidence, payerBefore: { payer: "parent", accountId: 83 } } },
    { ...valid, evidence: { ...evidence, freightLegs: [{ accountId: 84, amount: "9029.89" }] } },
    { ...valid, evidence: { ...evidence, confirmedUnpaidFreight: false } },
  ])
    expect(() => assertInitialFreightRevision(input, false, today, today)).toThrow();
  expect(() => assertInitialFreightRevision(valid, true, today, today)).toThrow();
  expect(() => assertInitialFreightRevision(valid, false, "2026-12-05", today)).toThrow();
});
