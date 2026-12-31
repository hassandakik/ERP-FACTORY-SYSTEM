import { describe, expect, it } from "vitest";
import { currencyAmountPrefix, currencySymbol } from "@shared/currencyCatalog";

describe("currency signs", () => {
  it("gives one sign for a currency, whatever the letter case", () => {
    expect(["USD", "eur", " gbp ", "XOF", "AUD", "LBP"].map(currencySymbol)).toEqual([
      "$",
      "€",
      "£",
      "CFA",
      "A$",
      "LL",
    ]);
  });

  it("shows the code when a currency has no sign of its own", () => {
    expect(currencySymbol("ZMW")).toBe("ZMW");
    expect(currencyAmountPrefix("XYZ")).toBe("XYZ ");
  });

  it("puts a space only after letters", () => {
    expect(currencyAmountPrefix("USD")).toBe("$");
    expect(currencyAmountPrefix("CAD")).toBe("CA$");
    expect(currencyAmountPrefix("CFA")).toBe("CFA ");
  });

  it("reads a missing currency as USD", () => {
    expect(currencySymbol(null)).toBe("$");
    expect(currencySymbol("")).toBe("$");
  });
});
