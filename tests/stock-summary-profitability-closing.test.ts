import { describe, expect, it } from "vitest";
import {
  reconcileClosingBalance,
  reconcileUnitemized,
} from "../server/services/reports/stock-summary-profitability/closingBalanceMath";
import {
  projectOpeningRow,
  type OpeningRow,
} from "../server/services/reports/stock-summary-profitability/openingBalanceMath";
import type { ScopedMovement } from "../server/services/reports/stock-summary-profitability/inwardsMath";

const stock = (
  quantity: string,
  totalValue: string,
  locationId = 5,
  stockItemId = 9,
  uom = "BL",
  groupId: number | null = 2
): OpeningRow =>
  projectOpeningRow(locationId, {
    stockItemId,
    quantity,
    totalValue,
    averageRate: "0",
    stockItemCode: "A",
    stockItemName: "Item",
    stockItemUom: uom,
    stockGroupId: groupId,
    stockGroupName: "Group",
    stockGroupCode: "G",
    categoryId: null,
    categoryName: null,
    stockItemActive: true,
  });
const line = (overrides: Partial<ScopedMovement> = {}): ScopedMovement => ({
  source: "offload",
  lineId: 1,
  locationId: 5,
  stockItemId: 9,
  stockGroupId: 2,
  uom: "BL",
  day: "2026-12-01",
  quantity: "2",
  value: "30",
  basis: "posted",
  declaredValue: "30",
  ...overrides,
});

describe("ERP closing balance reconciliation", () => {
  it("rolls forward quantity plus exact receipt less issue plus signed bridge", () => {
    const r = reconcileClosingBalance(
      [stock("10", "100")],
      [
        line(),
        line({ source: "sale", quantity: "-3", value: "-33" }),
        line({ source: "evidence:pos-edit", quantity: "0", value: "0.07" }),
      ],
      [stock("9", "97.07")]
    );
    expect(r.rows[0]).toMatchObject({
      inward: { quantity: "2", value: "30" },
      outward: { quantity: "3", value: "33" },
      corrections: { quantity: "0", value: "0.07" },
      calculated: { quantity: "9", carryingValue: "97.07" },
      matches: true,
    });
    expect(r.reconciliation).toMatchObject({ mismatchedRows: 0, absoluteCostDifference: "0" });
  });
  it("never hides a mismatch by overwriting the calculated close with historical", () => {
    const r = reconcileClosingBalance([stock("10", "100")], [line()], [stock("11", "129.99")]);
    expect(r.rows[0]).toMatchObject({
      calculated: { quantity: "12", carryingValue: "130" },
      historicalQuantity: "11",
      historicalCarryingValue: "129.99",
      quantityDifference: "1",
      valueDifference: "0.01",
      matches: false,
    });
  });
  it("detects offsetting discrepancies that cancel company-wide", () => {
    const r = reconcileClosingBalance(
      [stock("1", "10", 5), stock("1", "10", 6)],
      [],
      [stock("2", "20", 5), stock("0", "0", 6)]
    );
    expect(r.reconciliation).toMatchObject({
      mismatchedRows: 2,
      costDifference: "0",
      absoluteCostDifference: "20",
      byUom: [{ uom: "BL", quantityDifference: "0", absoluteQuantityDifference: "2" }],
    });
  });
  it("includes new, dormant, fully disposed and historical-only keys", () => {
    const r = reconcileClosingBalance(
      [stock("2", "20", 5, 9), stock("3", "30", 6, 9)],
      [line({ source: "sale", quantity: "-2", value: "-20" }), line({ lineId: 2, locationId: 7 })],
      [stock("3", "30", 6), stock("2", "30", 7), stock("1", "15", 8)]
    );
    expect(r.rows).toHaveLength(4);
    expect(r.rows.map((row) => row.matches)).toEqual([true, true, true, false]);
  });
  it("includes both transfer legs without adding to company stock", () => {
    const r = reconcileClosingBalance(
      [stock("5", "50", 5), stock("2", "20", 6)],
      [
        line({ source: "transfer-out", quantity: "-2", value: "-20" }),
        line({ source: "transfer-in", locationId: 6, quantity: "2", value: "20" }),
      ],
      [stock("3", "30", 5), stock("4", "40", 6)]
    );
    expect(r.calculatedTotals.carryingValue).toBe("70");
    expect(r.reconciliation.mismatchedRows).toBe(0);
    expect(r.reconciliationByLocation).toHaveLength(2);
  });
  it("retains silent movements and receipt lifecycle reversals as signed bridges", () => {
    const r = reconcileClosingBalance(
      [stock("3", "30")],
      [
        line({ source: "evidence:silent-production", quantity: "1", value: "0" }),
        line({ source: "evidence:intercompany-periodic-stock-hold", quantity: "-1", value: "-10" }),
      ],
      [stock("3", "20")]
    );
    expect(r.rows[0].corrections).toEqual({ quantity: "0", value: "-10", lines: 2 });
    expect(r.evidenceWarnings).toContain("CLOSING_ZERO_MOVEMENT_COST_REVIEW");
  });
  it("preserves negative stock, cost and valuation residue as separate financial components", () => {
    const r = reconcileClosingBalance(
      [stock("1", "10"), stock("0", "0", 6)],
      [
        line({ source: "sale", quantity: "-2", value: "-25" }),
        line({ source: "evidence:pos-edit", locationId: 6, quantity: "0", value: "0.25" }),
      ],
      [stock("-1", "-15"), stock("0", "0.25", 6)]
    );
    expect(r.calculatedTotals).toMatchObject({
      carryingValue: "-14.75",
      ownedValue: "0",
      shortageValue: "-15",
      anomalyValue: "0.25",
      financialValue: "-15",
    });
    expect(r.evidenceWarnings).toContain("CLOSING_VALUATION_ANOMALY");
  });
  it("does not blend mixed units or infer weight from bales", () => {
    const r = reconcileClosingBalance(
      [stock("2", "20"), stock("3.5", "7", 5, 10, "KG")],
      [],
      [stock("2", "20"), stock("3.5", "7", 5, 10, "KG")]
    );
    expect(r.calculatedTotals.quantitiesByUom.map((row) => [row.uom, row.quantity])).toEqual([
      ["BL", "2"],
      ["KG", "3.5"],
    ]);
    expect(r.calculatedTotals.weightKg).toBeNull();
  });
  it("flags metadata conflict and missing cost even when amounts match", () => {
    const r = reconcileClosingBalance([stock("2", "0", 5, 9, "BL", 2)], [], [stock("2", "0", 5, 9, "KG", null)]);
    expect(r.rows[0].metadataMismatch).toBe(true);
    expect(r.evidenceWarnings).toEqual(
      expect.arrayContaining(["CLOSING_ITEM_LOCATION_MISMATCH", "CLOSING_MISSING_COST"])
    );
  });
  it("maintains unitemized value separately and distinguishes unsupported allocation", () => {
    expect(reconcileUnitemized("-3079.48", "3079.48", "0")).toMatchObject({
      calculated: "0",
      difference: "0",
      matches: true,
    });
    expect(reconcileUnitemized("0", "1", "0")).toMatchObject({ difference: "1", matches: false });
    expect(reconcileUnitemized(null, "1", "0")).toMatchObject({ calculated: null, matches: null });
  });
  it("rejects duplicate source and snapshot keys, invalid numerics, unallocated location", () => {
    expect(() => reconcileClosingBalance([], [line(), line()], [])).toThrow("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    expect(() => reconcileClosingBalance([stock("1", "1"), stock("1", "1")], [], [])).toThrow(
      "STOCK_CLOSING_DUPLICATE_OPENING"
    );
    expect(() => reconcileClosingBalance([], [], [stock("1", "1"), stock("1", "1")])).toThrow(
      "STOCK_CLOSING_DUPLICATE_HISTORICAL"
    );
    expect(() => reconcileClosingBalance([], [line({ value: "bad" })], [])).toThrow(
      "STOCK_OPENING_INVALID_NUMERIC_EVIDENCE"
    );
    expect(() => reconcileClosingBalance([], [line({ locationId: null })], [])).toThrow(
      "STOCK_CLOSING_UNALLOCATED_MOVEMENT"
    );
  });
});
