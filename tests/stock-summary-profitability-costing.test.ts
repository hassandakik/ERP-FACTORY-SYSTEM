import { describe, expect, it } from "vitest";
import {
  summarizeCosting,
  costAccountingBasis,
  type CostingContext,
} from "../server/services/reports/stock-summary-profitability/costingMath";
import type { ScopedMovement } from "../server/services/reports/stock-summary-profitability/inwardsMath";

const context: CostingContext = {
  companyType: "erp",
  effectiveFrom: null,
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};
const line = (overrides: Partial<ScopedMovement> = {}): ScopedMovement => ({
  source: "sale",
  lineId: 1,
  locationId: 5,
  stockItemId: 9,
  stockGroupId: 2,
  uom: "BL",
  day: "2026-12-01",
  quantity: "-2",
  value: "-80.01",
  basis: "posted",
  declaredValue: null,
  voucherId: 15,
  documentValue: "120",
  commercialCost: "80.03",
  ...overrides,
});
const cost = (rows: ScopedMovement[], ctx = context) => summarizeCosting(rows, ctx).totals.commercialByBasis[0];

describe("stock summary historical costing", () => {
  it("uses recorded commercial cost separately from actual inventory relief", () => {
    expect(cost([line()])).toMatchObject({
      netCommercialDocumentCost: "80.03",
      netSaleStockRelief: "80.01",
      documentCostLessStockRelief: "0.02",
      commercialCogsCandidate: "80.03",
      bookedCogs: null,
      expectedPerpetualSaleCogsBeforeNotes: null,
    });
  });
  it("subtracts the credit note historical cost and separates stock restored from refund", () => {
    expect(
      cost([
        line(),
        line({
          source: "customer-return",
          quantity: "1",
          value: "20.04",
          documentValue: "50",
          commercialCost: "20.05",
        }),
      ])
    ).toMatchObject({
      netSaleDocumentValue: "70",
      netCommercialDocumentCost: "59.98",
      netSaleStockRelief: "59.97",
      documentCostLessStockRelief: "0.01",
    });
  });
  it("retains valuation bridge without treating transfers/consumption as COGS", () => {
    const r = summarizeCosting(
      [
        line(),
        line({ source: "transfer-in", quantity: "3", value: "50", declaredValue: "51" }),
        line({ source: "transfer-out", quantity: "-3", value: "-50", declaredValue: "-51" }),
        line({ source: "consumption", quantity: "-1", value: "-5" }),
        line({ source: "evidence:silent-production", quantity: "1", value: "4" }),
      ],
      context
    );
    expect(r.totals).toMatchObject({
      receiptCarryingValue: "50",
      issueCarryingValue: "135.01",
      signedBridgeValue: "4",
      netCarryingMovement: "-81.01",
      declaredLessCarryingValue: "0",
    });
    expect(r.totals.declaredBySource.map((row) => row.difference)).toEqual(["1", "-1"]);
    expect(r.totals.commercialByBasis[0].netCommercialDocumentCost).toBe("80.03");
  });
  it("splits an active cutover and does not invent booked COGS", () => {
    const r = summarizeCosting([line(), line({ lineId: 2, day: "2026-12-15" })], {
      ...context,
      effectiveFrom: "2026-12-15",
    });
    expect(r.periodBasis).toBe("mixed-periodic-perpetual");
    expect(
      r.totals.commercialByBasis.map((row) => [row.basis, row.expectedPerpetualSaleCogsBeforeNotes, row.bookedCogs])
    ).toEqual([
      ["periodic", null, null],
      ["perpetual", "80.01", null],
    ]);
  });
  it("does not confuse supplier partner or ledger-only businesses with ordinary ERP COGS", () => {
    expect(cost([line()], { ...context, companyType: "supplier_partner" })).toMatchObject({
      basis: "supplier-partner",
      commercialCogsCandidate: null,
    });
    expect(summarizeCosting([], { ...context, companyType: "properties" }).evidenceWarnings).toContain(
      "SPECIALIZED_COMMERCIAL_COST_SOURCE_REQUIRED"
    );
    expect(costAccountingBasis("supplier_partner", "2026-12-01", "2026-12-20")).toBe("supplier-partner");
  });
  it("flags legacy fallback rather than claiming perpetual journal expectation", () => {
    const r = cost([line({ basis: "stored-total" })], { ...context, effectiveFrom: "2026-12-01" });
    expect(r.netSaleStockRelief).toBe("80.01");
    expect(r.expectedPerpetualSaleCogsBeforeNotes).toBeNull();
    expect(r.evidenceWarnings).toContain("LEGACY_HISTORICAL_COST_ESTIMATE");
  });
  it("returns null for absent historical stock and commercial cost instead of zero", () => {
    const r = cost([line({ basis: "missing", value: "0", commercialCost: null })]);
    expect(r.netCommercialDocumentCost).toBeNull();
    expect(r.netSaleStockRelief).toBeNull();
    expect(r.evidenceWarnings).toContain("MISSING_HISTORICAL_STOCK_COST");
  });
  it("keeps signed reversal and anomalies visible", () => {
    const r = cost([
      line(),
      line({ lineId: 2, quantity: "1", value: "40", commercialCost: "-40", documentValue: "-60" }),
    ]);
    expect(r.netSaleStockRelief).toBe("40.01");
    expect(r.netCommercialDocumentCost).toBe("40.03");
    expect(cost([line({ value: "2" })]).evidenceWarnings).toContain("SALE_COST_SIGN_REVIEW");
  });
  it("flags zero-cost production but does not include it in COGS", () => {
    const r = summarizeCosting([line({ source: "evidence:silent-production", quantity: "90", value: "0" })], context);
    expect(r.totals.commercialByBasis).toEqual([]);
    expect(r.totals.costEvidence.zeroCostLines).toBe(1);
    expect(r.evidenceWarnings).toContain("ZERO_MOVEMENT_COST_REVIEW");
  });
  it("preserves exact item and group rollups with separate UOM-specific unit costs", () => {
    const r = summarizeCosting(
      [
        line(),
        line({
          lineId: 2,
          locationId: 6,
          stockItemId: 10,
          uom: "KG",
          quantity: "-4",
          commercialCost: "2",
          value: "-2",
        }),
      ],
      context
    );
    expect(r.itemRows).toHaveLength(2);
    expect(r.groupRows).toHaveLength(2);
    expect(r.totals.commercialByBasis[0].byUom.map((r) => [r.uom, r.netCommercialCostPerUnit])).toEqual([
      ["BL", "40.015"],
      ["KG", "0.5"],
    ]);
    expect(r.totals.commercialByBasis[0].netCommercialDocumentCost).toBe("82.03");
  });
  it("never divides by zero net sales and never double-counts a source line", () => {
    expect(
      cost([line(), line({ source: "customer-return", quantity: "2", value: "80.01", commercialCost: "80.03" })])
        .byUom[0].netCommercialCostPerUnit
    ).toBeNull();
    expect(() => summarizeCosting([line(), line()], context)).toThrow("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    expect(() => summarizeCosting([line({ day: "2026-11-30" })], context)).toThrow("STOCK_COSTING_DAY_OUT_OF_SCOPE");
  });
});
