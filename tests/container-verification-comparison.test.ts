/**
 * The proforma-vs-loaded comparison behind the container verification screen
 * and its exports: names for code-only rows, code matching that ignores case
 * and spaces, and averaged prices when a code appears on several rows.
 */
import { eurogulfComparisonCodes } from "../server/services/container-loaded-items/eurogulfComparisonCodes";
import { describe, expect, it } from "vitest";
import {
  compareProformaToLoaded,
  type ComparisonSourceRow,
} from "../server/routes/container-loaded-items/verificationComparison";

const row = (barcode: string, qty: number, extra: Partial<ComparisonSourceRow> = {}): ComparisonSourceRow => ({
  barcode,
  itemName: null,
  qty,
  weightPerBale: null,
  pricePerBale: null,
  ...extra,
});

describe("compareProformaToLoaded", () => {
  it("names a not-requested, code-only loaded row after its stock item", () => {
    const [result] = compareProformaToLoaded({
      proformaLines: [],
      loadedItems: [row("EG11824", 1)],
      aliasMap: new Map(),
      stockItemNames: new Map([["EG11824", "Baby Bedding 40 KGS"]]),
    });
    expect(result.statusQty).toBe("LOADED_NOT_IN_PROFORMA");
    expect(result.itemName).toBe("Baby Bedding 40 KGS");
    expect(result.barcode).toBe("EG11824");
  });

  it("falls back to the code only when no name is known anywhere", () => {
    const [result] = compareProformaToLoaded({
      proformaLines: [],
      loadedItems: [row("ZZ1", 1)],
      aliasMap: new Map(),
      stockItemNames: new Map(),
    });
    expect(result.itemName).toBe("ZZ1");
  });

  it("prefers the proforma's name over the stock item's", () => {
    const [result] = compareProformaToLoaded({
      proformaLines: [row("EG1", 2, { itemName: "Proforma name" })],
      loadedItems: [row("EG1", 2)],
      aliasMap: new Map(),
      stockItemNames: new Map([["EG1", "Stock name"]]),
    });
    expect(result.itemName).toBe("Proforma name");
    expect(result.statusQty).toBe("MATCH");
  });

  it("matches codes regardless of case and surrounding spaces", () => {
    const rows = compareProformaToLoaded({
      proformaLines: [row(" eg12194 ", 3, { itemName: "Ladies Body Tank Top" })],
      loadedItems: [row("EG12194", 3)],
      aliasMap: new Map(),
      stockItemNames: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].statusQty).toBe("MATCH");
  });

  it("matches a loaded alias code to the proforma's primary code", () => {
    const rows = compareProformaToLoaded({
      proformaLines: [row("EG1", 2, { itemName: "Boot" })],
      loadedItems: [row("SUP-99", 1)],
      aliasMap: new Map([["sup-99", "EG1"]]),
      stockItemNames: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ expectedQty: 2, loadedQty: 1, statusQty: "UNDER_LOADED" });
  });

  it("averages price and weight over every row of a code, weighted by quantity", () => {
    const [result] = compareProformaToLoaded({
      proformaLines: [row("EG1", 4, { itemName: "Boot", pricePerBale: "100", weightPerBale: "25" })],
      loadedItems: [
        row("EG1", 1, { pricePerBale: "100", weightPerBale: "20" }),
        row("EG1", 3, { pricePerBale: "120", weightPerBale: "30" }),
      ],
      aliasMap: new Map(),
      stockItemNames: new Map(),
    });
    expect(result.loadedQty).toBe(4);
    expect(result.loadedPricePerBale).toBe(115);
    expect(result.loadedWeightPerBale).toBe(27.5);
    expect(result.loadedTotalValue).toBe(460);
    expect(result.loadedWeightTotal).toBe(110);
    expect(result.priceStatus).toBe("PRICE_DIFF");
    expect(result.totalPriceDiff).toBe(60);
  });

  it("ignores unpriced rows when averaging the price", () => {
    const [result] = compareProformaToLoaded({
      proformaLines: [row("EG1", 2, { itemName: "Boot", pricePerBale: "50" })],
      loadedItems: [row("EG1", 1, { pricePerBale: "50" }), row("EG1", 1)],
      aliasMap: new Map(),
      stockItemNames: new Map(),
    });
    expect(result.loadedPricePerBale).toBe(50);
    expect(result.priceStatus).toBe("PRICE_MATCH");
  });

  it("classifies over, under and missing quantities", () => {
    const rows = compareProformaToLoaded({
      proformaLines: [row("A", 2, { itemName: "A" }), row("B", 5, { itemName: "B" }), row("C", 1, { itemName: "C" })],
      loadedItems: [row("A", 3), row("B", 2)],
      aliasMap: new Map(),
      stockItemNames: new Map(),
    });
    const status = Object.fromEntries(rows.map((r) => [r.barcode, r.statusQty]));
    expect(status).toEqual({ A: "OVER_LOADED", B: "UNDER_LOADED", C: "MISSING_FROM_LOADED" });
  });
});

describe("linked destination identities", () => {
  const context = { aliasMap: new Map<string, string>(), stockItemNames: new Map<string, string>() };
  const destinationCodes = new Map([["EG11311-LSHI", "EG11311"]]);

  it("compares a verified linked loading against the original proforma code", () => {
    const result = compareProformaToLoaded({
      ...context,
      destinationCodes,
      proformaLines: [row("EG11311", 2)],
      loadedItems: [row("EG11311-LSHI", 1), row(" eg11311-lshi ", 1)],
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ barcode: "EG11311", expectedQty: 2, loadedQty: 2, statusQty: "MATCH" });
  });

  it("matches Football on a cross-company comparison without PO links and preserves the loaded value", () => {
    const loadedItems = [row(" eg84451-lshi ", 1, { pricePerBale: "240" })];
    const result = compareProformaToLoaded({
      ...context,
      loadedItems,
      proformaLines: [row("EG84451", 1)],
      destinationCodes: eurogulfComparisonCodes(loadedItems, []),
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ barcode: "EG84451", statusQty: "MATCH", loadedTotalValue: 240 });
    expect(loadedItems[0].barcode).toBe(" eg84451-lshi ");
  });

  it("rejects conflicting links, other suffixes and other code families", () => {
    const loaded = ["EG84451-LSHI", "EG1-KIN", "MJS1-LSHI", "EGX-LSHI"].map((code) => row(code, 1));
    expect(
      eurogulfComparisonCodes(loaded, [
        { source: "EG84451-LSHI", destination: "EG2" },
        { source: "EG84451-LSHI", destination: "EG84451" },
      ]).size
    ).toBe(0);
  });

  it("keeps codes separate outside a destination comparison", () => {
    const result = compareProformaToLoaded({
      ...context,
      proformaLines: [row("EG11311", 1)],
      loadedItems: [row("EG11311-LSHI", 1)],
    });
    expect(result.map((line) => line.statusQty)).toEqual(["MISSING_FROM_LOADED", "LOADED_NOT_IN_PROFORMA"]);
  });

  it("preserves a separately loaded base code and prioritizes exact proforma matches", () => {
    const result = compareProformaToLoaded({
      ...context,
      destinationCodes,
      proformaLines: [row("EG11311", 1)],
      loadedItems: [row("EG11311", 1), row("EG11311-LSHI", 1)],
    });
    expect(result.map((line) => line.statusQty)).toEqual(["MATCH", "LOADED_NOT_IN_PROFORMA"]);
    const exact = compareProformaToLoaded({
      ...context,
      destinationCodes,
      proformaLines: [row("EG11311", 1), row("EG11311-LSHI", 1)],
      loadedItems: [row("EG11311-LSHI", 1)],
    });
    expect(exact.map((line) => line.statusQty)).toEqual(["MISSING_FROM_LOADED", "MATCH"]);
  });
});
