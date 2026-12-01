/**
 * Edge cases of shared/posZmwMoney.ts that the behaviour test does not reach:
 * every refusal and its exact message, the treatment of an empty or null
 * original Kwacha price, and when the whole-Kwacha reading of a cent-rounded
 * legacy price may (and may not) replace the nearest-ngwee reading.
 */
import { describe, expect, it } from "vitest";
import {
  calculateZmwSaleAmounts,
  resolvePostedZmwUnitPrices,
  resolveZmwUnitPrice,
  zmwAmountErrorMessages,
} from "../shared/posZmwMoney";

const fixed = (values: { toFixed(dp: number): string }[]) => values.map((value) => value.toFixed(2));

describe("resolveZmwUnitPrice", () => {
  it("requires the original Kwacha price unless reconstruction is explicitly allowed", () => {
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: "10" }, "20")).toThrow(
      "The original Kwacha unit price is required"
    );
    expect(resolveZmwUnitPrice({ quantity: 1, rate: "10" }, "20", true).toFixed(2)).toBe("200.00");
  });

  it("treats an empty or null original price as missing", () => {
    expect(resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "", rate: "10" }, "20", true).toFixed(2)).toBe(
      "200.00"
    );
    expect(
      resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: null, sellingPrice: "10" }, "20", true).toFixed(2)
    ).toBe("200.00");
    expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "" }, "20")).toThrow(
      zmwAmountErrorMessages.originalPriceRequired
    );
  });

  it("prefers the stored rate over the selling price when reconstructing", () => {
    expect(resolveZmwUnitPrice({ quantity: 1, rate: "2", sellingPrice: "3" }, "10", true).toFixed(2)).toBe("20.00");
  });

  it("refuses a missing, non-finite, zero or negative rate", () => {
    expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "5" }, "Infinity")).toThrow(
      /^Invalid USD\/ZMW rate$/
    );
    expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "5" }, "0")).toThrow(
      zmwAmountErrorMessages.rateRequired
    );
    expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "5" }, "-2")).toThrow(
      zmwAmountErrorMessages.rateRequired
    );
  });

  it("refuses a non-finite, zero or negative reconstructed USD price", () => {
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: "Infinity" }, "20", true)).toThrow(
      /^Invalid USD unit price$/
    );
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: "0" }, "20", true)).toThrow(
      zmwAmountErrorMessages.usdPriceRequired
    );
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: "-1" }, "20", true)).toThrow(
      zmwAmountErrorMessages.usdPriceRequired
    );
  });

  it("refuses a reconstructed price that rounds to zero ngwee", () => {
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: "0.0001" }, "20", true)).toThrow(
      zmwAmountErrorMessages.convertedPriceRequired
    );
  });

  it("refuses a non-finite, zero, negative or sub-ngwee original price", () => {
    expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "NaN" }, "20")).toThrow(
      /^Invalid Kwacha unit price$/
    );
    for (const price of ["0", "-5", "1.005"]) {
      expect(() => resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: price }, "20")).toThrow(
        zmwAmountErrorMessages.unitPrecision
      );
    }
    expect(resolveZmwUnitPrice({ quantity: 1, originalCurrencyRate: "0.01" }, "20").toFixed(2)).toBe("0.01");
  });
});

describe("calculateZmwSaleAmounts", () => {
  it("validates the rate before looking at the lines", () => {
    expect(() => calculateZmwSaleAmounts([], "Infinity")).toThrow(/^Invalid USD\/ZMW rate$/);
    expect(() => calculateZmwSaleAmounts([], "0")).toThrow(zmwAmountErrorMessages.rateRequired);
    expect(() => calculateZmwSaleAmounts([], "20")).toThrow(zmwAmountErrorMessages.noItems);
  });

  it("names the line whose quantity is not a number", () => {
    const lines = [
      { quantity: "1", originalCurrencyRate: "5" },
      { quantity: "NaN", originalCurrencyRate: "5" },
    ];
    expect(() => calculateZmwSaleAmounts(lines, "20")).toThrow(/^Invalid quantity on line 2$/);
    expect(() => calculateZmwSaleAmounts([{ quantity: "-1", originalCurrencyRate: "5" }], "20")).toThrow(
      zmwAmountErrorMessages.quantityRequired
    );
  });

  it("refuses a sale whose ngwee-rounded total is zero", () => {
    expect(() => calculateZmwSaleAmounts([{ quantity: "0.001", originalCurrencyRate: "1.00" }], "20")).toThrow(
      zmwAmountErrorMessages.totalRequired
    );
  });

  it("translates the native total to USD at the voucher rate, half-up to the cent", () => {
    expect(calculateZmwSaleAmounts([{ quantity: 3, originalCurrencyRate: "0.25" }], "10")).toEqual({
      nativeTotal: "0.75",
      usdTotal: 0.08,
    });
  });
});

describe("resolvePostedZmwUnitPrices", () => {
  const legacy = [{ quantity: 1, rate: "96.15" }];

  it("keeps the nearest ngwee when the posted total is absent or not a number", () => {
    for (const posted of [undefined, null, "", "NaN"]) {
      expect(fixed(resolvePostedZmwUnitPrices(legacy, "20.8", posted))).toEqual(["1999.92"]);
    }
  });

  it("uses the whole-Kwacha reading for a line with no, null or empty original price", () => {
    for (const originalCurrencyRate of [undefined, null, ""]) {
      expect(
        fixed(resolvePostedZmwUnitPrices([{ quantity: 1, rate: "96.15", originalCurrencyRate }], "20.8", "2000"))
      ).toEqual(["2000.00"]);
    }
  });

  it("never replaces a cashier-entered original Kwacha price", () => {
    expect(
      fixed(
        resolvePostedZmwUnitPrices([{ quantity: 1, rate: "96.15", originalCurrencyRate: "1999.92" }], "20.8", "2000")
      )
    ).toEqual(["1999.92"]);
  });

  it("keeps the nearest reading when it already adds up, even if the whole reading would too", () => {
    // $96.15 reads 1999.92 (whole 2000) and 2 x $96.30 reads 2003.04 (whole 2003):
    // both readings total K6,006.00, and the nearest one wins.
    const lines = [
      { quantity: 1, rate: "96.15" },
      { quantity: 2, rate: "96.30" },
    ];
    expect(fixed(resolvePostedZmwUnitPrices(lines, "20.8", "6006"))).toEqual(["1999.92", "2003.04"]);
  });

  it("names the quantity it cannot read while checking a line sum", () => {
    expect(() => resolvePostedZmwUnitPrices([{ quantity: "NaN", rate: "96.15" }], "20.8", "2000")).toThrow(
      /^Invalid quantity$/
    );
  });
});
