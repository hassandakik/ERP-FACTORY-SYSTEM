import { describe, expect, it } from "vitest";
import {
  summarizeOutwards,
  outwardCategory,
} from "../server/services/reports/stock-summary-profitability/outwardsMath";
import type { ScopedMovement } from "../server/services/reports/stock-summary-profitability/inwardsMath";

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

describe("stock summary outwards", () => {
  it("keeps sales document, commercial cost, and stock relief separate", () => {
    const r = summarizeOutwards([line()]);
    expect(r.totalValue).toBe("80.01");
    expect(r.issues[0]).toMatchObject({ category: "sale", quantity: "2", rate: "40.005" });
    expect(r.commercial).toMatchObject({
      saleDocumentValue: "120",
      commercialCost: "80.03",
      inventoryRelief: "80.01",
      commercialCostLessInventoryRelief: "0.02",
    });
  });
  it("separates transfer and consumption from commercial sales", () => {
    const r = summarizeOutwards([
      line(),
      line({ source: "transfer-out", value: "-90" }),
      line({ source: "consumption", value: "-19" }),
      line({ source: "transfer-in", quantity: "2", value: "90" }),
    ]);
    expect(r.totalValue).toBe("189.01");
    expect(r.commercial.saleDocumentValue).toBe("120");
    expect(r.byUom[0].quantity).toBe("6");
  });
  it("preserves negative stock issue cost and flags it", () => {
    const r = summarizeOutwards([line({ value: "3.25" })]);
    expect(r.totalValue).toBe("-3.25");
    expect(r.evidenceWarnings).toContain("NEGATIVE_ISSUE_COST");
  });
  it("does not count credit-note receipts as gross issues; separates refund and cost", () => {
    const r = summarizeOutwards([
      line(),
      line({ source: "customer-return", quantity: "1", value: "20.04", documentValue: "50", commercialCost: "20.05" }),
    ]);
    expect(r.totalValue).toBe("80.01");
    expect(r.commercial).toMatchObject({
      creditNoteDocumentValue: "50",
      creditNoteInventoryRestored: "20.04",
      saleLessCreditNoteDocumentValue: "70",
      saleCostLessCreditNoteDocumentCost: "59.98",
    });
    expect(r.commercial.byUom[0].saleLessCreditNoteQuantity).toBe("1");
  });
  it("keeps a signed negative sale document without adding gross outward quantity", () => {
    const r = summarizeOutwards([
      line(),
      line({ lineId: 2, quantity: "1", value: "40", documentValue: "-60", commercialCost: "-40" }),
    ]);
    expect(r.totalValue).toBe("80.01");
    expect(r.commercial).toMatchObject({ saleDocumentValue: "60", inventoryRelief: "40.01" });
    expect(r.commercial.byUom[0].saleQuantity).toBe("1");
  });
  it("recognizes debit notes, supplier returns and negative offloads as stock-only issues", () => {
    const r = summarizeOutwards([
      line({ source: "debit-note" }),
      line({ source: "supplier-return", documentValue: "81.99" }),
      line({ source: "offload" }),
    ]);
    expect(r.totalValue).toBe("240.03");
    expect(r.commercial.saleDocumentValue).toBe("0");
    expect(r.commercial.supplierCreditValue).toBe("81.99");
    expect(r.issues.map((row) => row.category)).toEqual(["debit-note", "supplier-return", "negative-offload"]);
  });
  it("does not inflate gross outwards with silent, lifecycle or transfer correction events", () => {
    for (const source of [
      "evidence:silent-consumption",
      "evidence:voided:intercompany-receipt-settlement-reversal",
      "evidence:stock-transfer-before-optional",
      "evidence:intercompany-periodic-stock-hold",
      "evidence:linked-receipt-partial-return",
    ]) {
      expect(outwardCategory(line({ source }))).toBeNull();
    }
  });
  it("does not silently turn missing document amounts into zero", () => {
    const r = summarizeOutwards([line({ documentValue: null, commercialCost: null })]);
    expect(r.commercial.saleDocumentValue).toBeNull();
    expect(r.commercial.commercialCostLessInventoryRelief).toBeNull();
    expect(r.evidenceWarnings).toContain("MISSING_SALE_DOCUMENT_AMOUNT");
  });
  it("flags fallback, zero and other issue costs", () => {
    const r = summarizeOutwards([line({ source: "evidence:unclassified", value: "0", basis: "rate" })]);
    expect(r.evidenceWarnings).toEqual(
      expect.arrayContaining([
        "LEGACY_ISSUE_COST_FALLBACK",
        "ZERO_ISSUE_COST_REVIEW",
        "OTHER_ISSUES_REQUIRE_SOURCE_REVIEW",
      ])
    );
  });
  it("separates units and refuses duplicate identities", () => {
    const r = summarizeOutwards([line(), line({ lineId: 2, uom: "KG", stockItemId: 10, quantity: "-1.5" })]);
    expect(r.byUom.map((row) => [row.uom, row.quantity])).toEqual([
      ["BL", "2"],
      ["KG", "1.5"],
    ]);
    expect(() => summarizeOutwards([line(), line()])).toThrow("STOCK_PERIOD_DUPLICATE_MOVEMENT");
  });
});
