import { describe, expect, it } from "vitest";
import {
  doubleStickerSelection,
  readDoubleStickerRules,
  stickerCopiesForProduct,
} from "../shared/doubleStickerSelection";

describe("double sticker rules", () => {
  it("matches either a product or its assigned color, with two copies maximum", () => {
    const rules = doubleStickerSelection([1, 2], ["no-bale"]);
    expect(stickerCopiesForProduct(rules, { id: 1, labelDesignColor: "red" })).toBe(2);
    expect(stickerCopiesForProduct(rules, { id: 2, labelDesignColor: "no-bale" })).toBe(2);
    expect(stickerCopiesForProduct(rules, { id: 3, labelDesignColor: "no-bale" })).toBe(2);
    expect(stickerCopiesForProduct(rules, { id: 4, labelDesignColor: "red" })).toBe(1);
    expect(stickerCopiesForProduct(rules, { id: 4, labelDesignColor: null })).toBe(1);
  });

  it("matches absent colors only when the no-assigned-color rule is selected", () => {
    const rules = doubleStickerSelection([], [null]);
    expect(stickerCopiesForProduct(rules, { id: 1, labelDesignColor: null })).toBe(2);
    expect(stickerCopiesForProduct(rules, { id: 2, labelDesignColor: "no-bale" })).toBe(1);
    expect(stickerCopiesForProduct(doubleStickerSelection([], []), { id: 1 })).toBe(1);
  });

  it("re-evaluates new and recolored products without changing the original rule set", () => {
    const rules = doubleStickerSelection([1], ["no-bale"]);
    const product = { id: 9, labelDesignColor: "red" };
    expect(stickerCopiesForProduct(rules, product)).toBe(1);
    expect(stickerCopiesForProduct(rules, { ...product, labelDesignColor: "no-bale" })).toBe(2);
    expect(stickerCopiesForProduct(rules, product)).toBe(1);
    expect(stickerCopiesForProduct(rules, { ...product, id: 1 })).toBe(2);
    expect(stickerCopiesForProduct(doubleStickerSelection([], []), { ...product, labelDesignColor: "no-bale" })).toBe(
      1
    );
  });

  it("prints one sticker for saved exceptions and two for future uncolored items", () => {
    const saved = readDoubleStickerRules({ doubleStickerColorSlugs: [null], doubleStickerExcludedIds: [1, -2, "2"] });
    const rules = doubleStickerSelection(saved.productIds, saved.colorSlugs, saved.excludedIds);
    expect(stickerCopiesForProduct(rules, { id: 1, labelDesignColor: null })).toBe(1);
    expect(stickerCopiesForProduct(rules, { id: 2 })).toBe(2);
  });

  it("defaults empty and discards invalid settings values", () => {
    expect(readDoubleStickerRules({})).toEqual({ productIds: [], colorSlugs: [], excludedIds: [] });
    expect(
      readDoubleStickerRules({
        doubleStickerProductIds: [1, "1", -2, 0, 1.5],
        doubleStickerColorSlugs: ["no-bale", null, false, ""],
      })
    ).toEqual({ productIds: [1], colorSlugs: ["no-bale", null], excludedIds: [] });
  });
});
