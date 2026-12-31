import { describe, expect, it } from "vitest";
import {
  classifyMovement,
  summarizeInwards,
  type ScopedMovement,
} from "../server/services/reports/stock-summary-profitability/inwardsMath";

const line = (overrides: Partial<ScopedMovement> = {}): ScopedMovement => ({
  source: "offload",
  lineId: 1,
  locationId: 5,
  stockItemId: 9,
  stockGroupId: 2,
  day: "2026-12-01",
  quantity: "3",
  value: "100.03",
  basis: "posted",
  declaredValue: "99.99",
  uom: "BL",
  ...overrides,
});

describe("stock summary inwards", () => {
  it("uses posted moved value rather than declared value or rounded rate", () => {
    const result = summarizeInwards([line(), line({ lineId: 2, quantity: "7", value: "200.07" })]);
    expect(result.totalValue).toBe("300.1");
    expect(result.receipts[0]).toMatchObject({ quantity: "10", rate: "30.01", category: "container-offload" });
  });
  it("tracks both transfer legs but only received stock is inward", () => {
    const result = summarizeInwards([
      line({ source: "transfer-in", quantity: "5", value: "523.35" }),
      line({ source: "transfer-out", locationId: 6, quantity: "-5", value: "-523.35" }),
    ]);
    expect(result.totalValue).toBe("523.35");
    expect(result.outward).toHaveLength(1);
  });
  it("keeps silent, lifecycle reversals, and charges in signed bridge", () => {
    const result = summarizeInwards([
      line({ source: "evidence:intercompany-receipt-settlement", value: "100" }),
      line({ source: "evidence:intercompany-periodic-stock-hold", quantity: "-3", value: "-100" }),
      line({ source: "evidence:silent-production", value: "10" }),
      line({ source: "evidence:stock-transfer-order-charges", quantity: "0", value: "2" }),
    ]);
    expect(result.totalValue).toBe("100");
    expect(result.bridgeValue).toBe("-88");
    expect(result.bridge).toHaveLength(3);
  });
  it("does not inflate turnover with offsetting transfer corrections or proven voids", () => {
    const result = summarizeInwards([
      line({ source: "evidence:stock-transfer-before-optional", quantity: "394", value: "40801.45" }),
      line({ source: "evidence:stock-transfer-order-charge-correction", quantity: "394", value: "40801.45" }),
      line({ source: "evidence:voided:intercompany-receipt-settlement", quantity: "3", value: "100" }),
      line({ source: "evidence:voided:intercompany-receipt-settlement-reversal", quantity: "-3", value: "-100" }),
    ]);
    expect(result.totalValue).toBe("0");
    expect(result.bridge).toHaveLength(4);
  });
  it("does not count negative offloads or supplier returns as receipts", () => {
    expect(classifyMovement(line({ quantity: "-1", value: "-5" }))).toBe("outward");
    expect(classifyMovement(line({ source: "supplier-return", quantity: "-1", value: "-5" }))).toBe("outward");
  });
  it("uses cost of returned stock, not customer refund", () => {
    const result = summarizeInwards([
      line({ source: "customer-return", quantity: "1", value: "82.24", declaredValue: "120" }),
    ]);
    expect(result.receipts[0]).toMatchObject({ category: "customer-return", value: "82.24" });
  });
  it("separates quantities by UOM and preserves zero costs", () => {
    const result = summarizeInwards([
      line(),
      line({ lineId: 2, uom: "KG", stockItemId: 10, quantity: "4.5", value: "0" }),
    ]);
    expect(result.byUom.map((r) => [r.uom, r.quantity])).toEqual([
      ["BL", "3"],
      ["KG", "4.5"],
    ]);
    expect(result.totalValue).toBe("100.03");
  });
  it("flags fallback and unusual costs", () => {
    const result = summarizeInwards([line({ basis: "rate", value: "-5" })]);
    expect(result.evidenceWarnings).toEqual(["LEGACY_COST_FALLBACK", "NEGATIVE_RECEIPT_COST"]);
  });
  it("rejects duplicated source-line identities", () => {
    expect(() => summarizeInwards([line(), line()])).toThrow("STOCK_PERIOD_DUPLICATE_MOVEMENT");
  });
  it("keeps production and positive adjustments distinct", () => {
    const result = summarizeInwards([line({ source: "production" }), line({ source: "adjustment" })]);
    expect(result.receipts.map((r) => r.category)).toEqual(["production", "positive-adjustment"]);
  });
});
