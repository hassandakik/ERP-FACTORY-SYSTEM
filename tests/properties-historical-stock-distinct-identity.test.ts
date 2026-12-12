import { describe, expect, it } from "vitest";
import {
  groupHistoricalStockConflicts,
  historicalStockAssignments,
} from "../server/services/intercompany/payment-core/historicalOtwStockMapping";

const item = (id: number, companyId: number, code: string, name: string, categoryId?: number) => ({
  id,
  companyId,
  code,
  name,
  categoryId,
  uom: "BALE",
  active: true,
  deletedAt: null,
});
const line = (id: number, poId: number, stockItemId: number, itemName = "Original label") => ({
  line: { id, poId, stockItemId, itemName },
});
const category = (id: number, companyId: number, name: string, active = true) => ({ id, companyId, name, active });

describe("historical Properties distinct stock identities", () => {
  it("preserves different exact barcodes with the same description across sources and an existing target", () => {
    const data = {
      stockCatalog: [item(5, 11, "0012", "Blanket"), item(6, 12, "0013", "Blanket"), item(7, 10, "E-742", "Blanket")],
      stockAliases: [{ companyId: 11, stockItemId: 5, aliasCode: "0005" }],
      lines: [line(20, 30, 5), line(21, 31, 6)],
    };
    const a = historicalStockAssignments(data, 30, 11, 10, new Map(), true);
    const b = historicalStockAssignments(data, 31, 12, 10, new Map(), true);
    expect([...a, ...b]).toMatchObject([
      {
        propertiesStockItemId: null,
        code: "0012",
        aliases: ["0005"],
        name: "Blanket",
        uom: "BALE",
        originalItemName: "Original label",
      },
      {
        propertiesStockItemId: null,
        code: "0013",
        aliases: [],
        name: "Blanket",
        uom: "BALE",
        originalItemName: "Original label",
      },
    ]);
    expect(groupHistoricalStockConflicts([...a, ...b], true)).toEqual([]);
    expect(groupHistoricalStockConflicts([...a, ...b])).toEqual([5, 6]);
    expect(() => historicalStockAssignments(data, 30, 11, 10)).toThrow(/explicit code mapping/);
  });

  it("holds a genuine alias-to-primary collision, including across source companies", () => {
    const data = {
      stockCatalog: [item(5, 11, "0012", "Blanket"), item(6, 12, "0013", "Blanket")],
      stockAliases: [{ companyId: 11, stockItemId: 5, aliasCode: "0013" }],
      lines: [line(20, 30, 5), line(21, 31, 6)],
    };
    const a = historicalStockAssignments(data, 30, 11, 10, new Map(), true);
    const b = historicalStockAssignments(data, 31, 12, 10, new Map(), true);
    expect(groupHistoricalStockConflicts([...a, ...b], true)).toEqual([5, 6]);
  });

  it("plans an exact active category by tenant, holds different categories on one barcode, and rejects ambiguous targets", () => {
    const data = {
      stockCatalog: [item(5, 11, "0012", "Blanket", 70), item(6, 12, "0012", "Blanket", 71)],
      stockCategories: [category(70, 11, "Mixed 2"), category(71, 12, "Winter")],
      stockAliases: [],
      lines: [line(20, 30, 5), line(21, 31, 6)],
    };
    const a = historicalStockAssignments(data, 30, 11, 10, new Map(), true);
    const b = historicalStockAssignments(data, 31, 12, 10, new Map(), true);
    expect(a[0].category).toBe("Mixed 2");
    expect(b[0].category).toBe("Winter");
    expect(groupHistoricalStockConflicts([...a, ...b], true)).toEqual([5, 6]);
    expect(() =>
      historicalStockAssignments(
        {
          ...data,
          stockCategories: [...data.stockCategories, category(72, 10, "Mixed 2"), category(73, 10, "mixed 2")],
        },
        30,
        11,
        10,
        new Map(),
        true
      )
    ).toThrow(/Properties category conflicts/);
  });
});
