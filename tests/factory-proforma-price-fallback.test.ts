import { describe, expect, it } from "vitest";
import {
  normalizeFactoryPriceCode,
  applyFactoryPriceSuggestions,
  positiveFactoryPrice,
  resolveFactoryBalePrice,
  resolveFactoryProformaPricing,
} from "../shared/factoryPriceFallback";

describe("Factory proforma price fallback", () => {
  it("preserves an entered document price before an agreement or selling price", () => {
    expect(resolveFactoryBalePrice({ itemPrice: "95.50", agreedPrice: "90", sellingPrice: "110" })).toBe("95.50");
  });

  it.each([undefined, null, "", "  ", 0, "0", "0.00"])(
    "uses the saved agreement when the document price is %s",
    (itemPrice) => {
      expect(resolveFactoryBalePrice({ itemPrice, agreedPrice: "85", sellingPrice: "110" })).toBe("85");
    }
  );

  it("uses selling price when neither the document nor agreement has a positive price", () => {
    expect(resolveFactoryBalePrice({ itemPrice: "0.00", agreedPrice: "0.00", sellingPrice: "75.00" })).toBe("75.00");
    expect(resolveFactoryBalePrice({ itemPrice: null, agreedPrice: null, sellingPrice: "75.00" })).toBe("75.00");
  });

  it("does not mistake invalid or non-finite values for prices", () => {
    for (const value of ["not a price", "Infinity", NaN, -1, "-0.01", true]) {
      expect(positiveFactoryPrice(value)).toBeNull();
    }
  });

  it("normalizes article matching across case and surrounding whitespace", () => {
    expect(normalizeFactoryPriceCode(" ccr extra ")).toBe("CCR EXTRA");
  });

  it("refuses a selected article with no usable price instead of persisting zero", () => {
    expect(() => resolveFactoryProformaPricing({ articleCode: "A", pricePerBale: "0.00" }, {}))
      .toThrow("No price is available for A");
  });

  it("preserves per-kg pricing without substituting a per-bale selling price", () => {
    expect(resolveFactoryProformaPricing({ articleCode: "A", pricingMode: "per_kg", pricePerKg: "2.50" }, { sellingPrice: "100" }))
      .toEqual({ pricingMode: "per_kg", pricePerBale: "0", pricePerKg: "2.50" });
    expect(() => resolveFactoryProformaPricing({ articleCode: "A", pricingMode: "per_kg", pricePerKg: "0" }, { sellingPrice: "100" }))
      .toThrow("Enter a price per kg for A");
  });

  it("fills newly added rows and keeps a manually entered price when suggestions refresh", () => {
    expect(applyFactoryPriceSuggestions({ A: "90", B: "0.00", C: "82" }, { A: "90", C: "80" }, { A: "85", B: "70", C: "75" }))
      .toEqual({ A: "85", B: "70", C: "82" });
  });

  it("clears a previous destination's automatic prices while preserving manual edits", () => {
    expect(applyFactoryPriceSuggestions({ A: "90", C: "82" }, { A: "90", C: "80" }, {}))
      .toEqual({ C: "82" });
  });

  it("does not schedule another render when all suggested prices are already displayed", () => {
    const prices = { A: "90" };
    expect(applyFactoryPriceSuggestions(prices, { A: "90" }, { A: "90" })).toBe(prices);
  });
});
