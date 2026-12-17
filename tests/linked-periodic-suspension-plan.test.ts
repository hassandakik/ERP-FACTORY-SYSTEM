import { describe, expect, it } from "vitest";
import { linkedReceiptStockEvidence } from "../server/services/intercompany/linkedReceiptStockEvidence";
import { planLinkedPeriodicSuspension } from "../server/services/intercompany/planLinkedPeriodicSuspension";

const scope = { companyId: 1, receiptId: 3, locationId: 135, tradeId: 137, postingDate: "2026-12-09" };
const before = { quantity: "-1.000", totalValue: "-105.24", costMemory: "105.2400000" };
const after = { quantity: "3.000", totalValue: "318.11", costMemory: "106.0366667" };
const archived = linkedReceiptStockEvidence({
  ...scope,
  stockItemId: 7100,
  movementId: 129188,
  receivedQuantity: "4.000",
  receivedValue: "423.35",
  image: { before, after, existedBefore: true },
  settlement: { grossValue: "424.15", cogsVariance: "0.80" },
});
const row = {
  stockItemId: 7100,
  movementId: 129188,
  gross: "424.15",
  quantity: "4.000",
  settlement: { valueDelta: "423.35", cogsVariance: "0.80" },
  canonical: {
    companyId: 1,
    locationId: 135,
    stockItemId: 7100,
    tradeId: 137,
    id: 129188,
    date: "2026-12-09",
    kind: "receipt",
    sourceType: "intercompany-destination-receipt",
    quantity: "4.000000",
    value: "424.15",
    reversed: false,
  },
  current: after,
};
const request = {
  ...scope,
  basis: "historical-periodic",
  evidenceVersion: "linked-receipt-stock-v2",
  evidence: [archived],
  rows: [row],
};

describe("exact periodic linked suspension plans", () => {
  it("returns the original shortage at its archived cost, not the gross receipt rate", () => {
    expect(planLinkedPeriodicSuspension(request)).toEqual([
      {
        stockItemId: 7100,
        movementId: 129188,
        quantity: "4.000",
        grossValue: "424.15",
        inventoryValue: "423.35",
        settlementVariance: "0.80",
        before: after,
        after: before,
        shortageAdded: "1.000",
      },
    ]);
  });
  it("uses the current image so later consumption is never rolled back", () => {
    const current = { quantity: "2.000", totalValue: "212.07", costMemory: "106.0350000" };
    const [item] = planLinkedPeriodicSuspension({ ...request, rows: [{ ...row, current }] });
    expect(item.after).toEqual({ quantity: "-2.000", totalValue: "-211.28", costMemory: "105.2400000" });
    expect(item.shortageAdded).toBe("2.000");
  });
  it("rejects changed settlement, duplicate rows and unrelated or reversed movements", () => {
    for (const bad of [
      [{ ...row, settlement: { ...row.settlement, valueDelta: "424.15" } }],
      [{ ...row, canonical: { ...row.canonical, locationId: 999 } }],
      [{ ...row, canonical: { ...row.canonical, reversed: true } }],
      [row, row],
    ])
      expect(() => planLinkedPeriodicSuspension({ ...request, rows: bad })).toThrow();
    expect(() => planLinkedPeriodicSuspension({ ...request, basis: "git" })).toThrow();
  });
  it("allows the exact receipt removal to create a negative quantity or value while restoring cost memory", () => {
    const [item] = planLinkedPeriodicSuspension({
      ...request,
      rows: [{ ...row, current: { quantity: "5.000", totalValue: "250.00", costMemory: "50.0000000" } }],
    });
    expect(item.after).toEqual({ quantity: "1.000", totalValue: "-173.35", costMemory: "105.2400000" });
    expect(item.shortageAdded).toBe("0.000");
  });
});
