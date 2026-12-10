import { describe, expect, it } from "vitest";
import { linkedReceiptStockEvidence } from "../server/services/intercompany/linkedReceiptStockEvidence";
import { planLinkedReceiptLifecycle } from "../server/services/intercompany/linkedReceiptLifecycle";
const image = {
  existedBefore: true,
  before: { quantity: "20.125", totalValue: "200.31", costMemory: "9.9532919" },
  after: { quantity: "21.251", totalValue: "220.43", costMemory: "10.3722178" },
};
const movement = {
  companyId: 1,
  receiptId: 22,
  locationId: 3,
  stockItemId: 53,
  movementId: 19,
  receivedQuantity: "1.126",
  receivedValue: "20.12",
  image,
};

describe("exact linked receipt stock evidence", () => {
  it("keeps thousandths, cents and both cost memories bound to the movement", () => {
    const row = linkedReceiptStockEvidence(movement);
    expect(row.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(row.before).toEqual(image.before);
    expect(row.after).toEqual(image.after);
    expect(
      linkedReceiptStockEvidence({ ...movement, stockItemId: 56 }).digest,
    ).not.toEqual(row.digest);
  });
  it("binds signed shortage and actual inventory delta to the gross receipt", () => {
    const negative = {
      ...movement,
      receivedQuantity: "1.000",
      receivedValue: "20.00",
      settlement: { grossValue: "30.00", cogsVariance: "10.00" },
      image: {
        existedBefore: true,
        before: { quantity: "-2.000", totalValue: "-40.00", costMemory: "20.0000000" },
        after: { quantity: "-1.000", totalValue: "-20.00", costMemory: "20.0000000" },
      },
    };
    expect(linkedReceiptStockEvidence(negative).settlement).toEqual(negative.settlement);
    expect(() => linkedReceiptStockEvidence({ ...negative, settlement: undefined })).toThrow();
    expect(() => linkedReceiptStockEvidence({ ...negative, settlement: { grossValue: "30.00", cogsVariance: "9.99" } })).toThrow();
  });
  it("rejects missing images, quantity drift and a one-cent discrepancy", () => {
    expect(() =>
      linkedReceiptStockEvidence({ ...movement, image: undefined }),
    ).toThrow();
    expect(() =>
      linkedReceiptStockEvidence({ ...movement, receivedQuantity: "1.120" }),
    ).toThrow();
    expect(() =>
      linkedReceiptStockEvidence({ ...movement, receivedValue: "20.11" }),
    ).toThrow();
    expect(() =>
      linkedReceiptStockEvidence({
        ...movement,
        image: { ...image, existedBefore: false },
      }),
    ).toThrow();
  });
});

describe("linked receipt lifecycle intent", () => {
  const active = {
    receiptId: 22,
    companyId: 1,
    version: 1,
    state: "active" as const,
  };
  const request = { receiptId: 22, companyId: 1, expectedVersion: 1 };
  it("makes suspension reversible without minting another receipt", () => {
    const suspended = planLinkedReceiptLifecycle(active, {
      ...request,
      action: "suspend",
    });
    expect(suspended).toEqual({
      version: 2,
      state: "suspended",
      effect: "compensate-original-receipt",
    });
    expect(
      planLinkedReceiptLifecycle(
        { ...active, ...suspended },
        { ...request, expectedVersion: 2, action: "restore" },
      ),
    ).toEqual({ version: 3, state: "active", effect: "compensate-suspension" });
  });
  it("holds a stale command, foreign company, repeat suspension and restoring a reversed receipt", () => {
    const reversed = planLinkedReceiptLifecycle(active, {
      ...request,
      action: "reverse",
    });
    const suspended = planLinkedReceiptLifecycle(active, {
      ...request,
      action: "suspend",
    });
    expect(() =>
      planLinkedReceiptLifecycle(active, {
        ...request,
        expectedVersion: 2,
        action: "reverse",
      }),
    ).toThrow();
    expect(() =>
      planLinkedReceiptLifecycle(active, {
        ...request,
        companyId: 2,
        action: "suspend",
      }),
    ).toThrow();
    expect(() =>
      planLinkedReceiptLifecycle(
        { ...active, ...suspended },
        { ...request, expectedVersion: 2, action: "suspend" },
      ),
    ).toThrow();
    expect(() =>
      planLinkedReceiptLifecycle(
        { ...active, ...reversed },
        { ...request, expectedVersion: 2, action: "restore" },
      ),
    ).toThrow();
  });
});

describe("linked receipt date correction intent", () => {
  const active = {receiptId:22,companyId:1,version:3,state:"active" as const,postingDate:"2026-12-09"};
  const request = {receiptId:22,companyId:1,expectedVersion:3,action:"correct-date" as const,postingDate:"2026-12-10"};
  it("requires reversal on the original day and a repost on the new day without changing the receipt identity", () => {
    expect(planLinkedReceiptLifecycle(active,request)).toEqual({
      version:4,state:"active",effect:"compensate-and-repost",
      originalPostingDate:"2026-12-09",postingDate:"2026-12-10",
    });
  });
  it("rejects premature redating of suspended receipts, date rollover and same-day no-ops", () => {
    expect(()=>planLinkedReceiptLifecycle({...active,state:"suspended"},request)).toThrow();
    for (const postingDate of ["2026-02-29","2026-12-09","2026-12-9","2026-13-01","2027-01-01T00:00:00Z"]) {
      expect(()=>planLinkedReceiptLifecycle(active,{...request,postingDate})).toThrow();
    }
  });
});
