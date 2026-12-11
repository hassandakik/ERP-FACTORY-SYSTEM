import { describe, expect, it } from "vitest";
import { classifyExistingPo, type ExistingPoEvidence } from "../server/services/intercompany/list-existing-po-review/existingPoReview";

const sample: ExistingPoEvidence = {
  hasTradeHistory: false,
  usesPropertiesSupplier: false,
  containerOwnedByErp: true,
  containerDeleted: false,
  supplierActive: true,
  purchaseVoucherValid: true,
  purchaseVoucherReversed: false,
  poStatus: "Open",
  containerStatus: "OTW",
  offloadDate: null,
  hasOffloadEvidence: false,
  siblingPoCount: 1,
  lineCount: 2,
  currency: "USD",
  hasHistoricalFx: false,
  freightPaidBy: "supplier",
  baseCost: "10000.00",
  voucherTotal: "10000.00",
};

describe("existing PO discovery classification (never authorizes posting)", () => {
  it("treats an unreceived PO as review-only", () => {
    expect(classifyExistingPo(sample)).toBe("unreceived-review");
  });

  it("prevents reprocessing any prior trade or possible Properties supplier", () => {
    expect(classifyExistingPo({ ...sample, hasTradeHistory: true })).toBe("already-linked");
    expect(classifyExistingPo({ ...sample, usesPropertiesSupplier: true })).toBe("possible-centralized");
  });

  it.each([
    { containerOwnedByErp: false },
    { containerDeleted: true },
    { supplierActive: false },
    { purchaseVoucherValid: false },
    { purchaseVoucherReversed: true },
    { poStatus: "Closed" },
    { lineCount: 0 },
    { siblingPoCount: 0 },
    { baseCost: "0.00" },
    { voucherTotal: null },
    { baseCost: "NaN" },
  ])("holds invalid original evidence: %o", (change) => {
    expect(classifyExistingPo({ ...sample, ...change })).toBe("evidence-review");
  });

  it.each([
    { hasOffloadEvidence: true },
    { offloadDate: "2026-11-01" },
    { containerStatus: "OFFLOADED" },
    { containerStatus: null },
  ])("requires received/unknown lifecycle review: %o", (change) => {
    expect(classifyExistingPo({ ...sample, ...change })).toBe("received-review");
  });

  it("holds multi-PO containers, native FX and charge mismatch", () => {
    expect(classifyExistingPo({ ...sample, siblingPoCount: 2 })).toBe("group-review");
    expect(classifyExistingPo({ ...sample, currency: "ZMW" })).toBe("fx-review");
    expect(classifyExistingPo({ ...sample, hasHistoricalFx: true })).toBe("fx-review");
    expect(classifyExistingPo({ ...sample, freightPaidBy: "parent" })).toBe("charge-review");
    expect(classifyExistingPo({ ...sample, voucherTotal: "9999.99" })).toBe("charge-review");
    expect(classifyExistingPo({ ...sample, baseCost: "900719925474099.01", voucherTotal: "900719925474099.02" })).toBe(
      "charge-review"
    );
  });
});
