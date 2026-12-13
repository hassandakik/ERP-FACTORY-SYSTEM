/**
 * CFA sale amounts fall back to the USD posting whenever a typed CFA price
 * cannot be trusted, and a posted sale's CFA unit prices read back only from
 * usable prices: an unreadable rate, a negative price, a zero total or a
 * legacy price too coarse to round all leave the safer reading in place.
 */
import { describe, expect, it } from "vitest";
import { exactCfaSaleAmounts, resolvePostedCfaUnitPrices } from "../shared/posCfaMoney";

const prices = (values: { toFixed: (places: number) => string }[] | null) => values?.map((v) => v.toFixed(2)) ?? null;

describe("CFA sale amount edges", () => {
  it("keeps the USD posting for an unreadable rate or a sale worth nothing", () => {
    const line = { quantity: "1", rate: "1", originalCurrencyRate: "600" };
    expect(exactCfaSaleAmounts([line], "Infinity")).toBeNull();
    expect(exactCfaSaleAmounts([line], "abc")).toBeNull();
    expect(exactCfaSaleAmounts([{ quantity: "2", rate: "0", originalCurrencyRate: "0" }], "600")).toBeNull();
    expect(exactCfaSaleAmounts([{ quantity: "1", sellingPrice: "1", originalCurrencyRate: "600" }], "600")).toEqual({
      nativeTotal: "600.00",
      usdTotal: 1,
    });
  });

  it("reads no prices for an unusable rate or a negative stored price", () => {
    expect(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "1" }], "0", null)).toBeNull();
    expect(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "-1" }], "600", null)).toBeNull();
    expect(resolvePostedCfaUnitPrices([{ quantity: "1" }], "600", null)).toBeNull();
  });

  it("reads six-decimal prices to the cent and leaves too-coarse legacy prices at the nearest franc", () => {
    expect(prices(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "66.116529" }], "605", null))).toEqual([
      "40000.50",
    ]);
    // At 50,000 CFA per USD one cent spans 500 francs: too wide to choose a round price.
    expect(prices(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "1.23" }], "50000", null))).toEqual(["61500.00"]);
  });

  it("checks round prices against the posted total, counting an unreadable quantity as none", () => {
    const lines = [{ quantity: "x", rate: "66.12" }];
    expect(prices(resolvePostedCfaUnitPrices(lines, "605", "0"))).toEqual(["40003.00"]);
    expect(prices(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "66.12" }], "605", "40000"))).toEqual([
      "40000.00",
    ]);
    expect(prices(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "66.12" }], "605", "40003"))).toEqual([
      "40003.00",
    ]);
    expect(prices(resolvePostedCfaUnitPrices([{ quantity: "1", rate: "66.12" }], "605", "39000"))).toEqual([
      "40003.00",
    ]);
  });
});
