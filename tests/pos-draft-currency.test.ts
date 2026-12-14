import { describe, expect, it } from "vitest";
import { draftCurrencyMetadata, projectDraftPrice } from "../shared/posDraftCurrency";

describe("POS draft currency", () => {
  it("keeps the typed native price and canonical USD value separate", () => {
    const native = projectDraftPrice("2000", "ZMW", "ZMW", 20.8);
    expect(native.rate).toBe(2000);
    expect(native.rateUSD).toBeCloseTo(2000 / 20.8, 10);
    expect(projectDraftPrice(native.rateUSD, "USD", "ZMW", 20.8).rate).toBe(2000);
    expect(projectDraftPrice("2000", "ZMW", "USD", 20.8).rate).toBeCloseTo(native.rateUSD, 10);
  });
  it("uses CFA whole-franc precision without treating CFA prices as USD", () => {
    expect(projectDraftPrice("1500", "CFA", "USD", 600).rate).toBe(2.5);
    expect(projectDraftPrice("2.501", "USD", "CFA", 600).rate).toBe(1501);
  });
  it("never invents the original currency or a missing quote", () => {
    expect(draftCurrencyMetadata(null, null)).toEqual({ currencyCode: null, exchangeRate: null });
    expect(draftCurrencyMetadata("ZMW", null)).toBeNull();
    expect(draftCurrencyMetadata("ZMW", 0)).toBeNull();
    expect(draftCurrencyMetadata("ZMW", 20.8)?.exchangeRate).toBe("20.8000000000");
    expect(draftCurrencyMetadata("USD", null)?.currencyCode).toBe("USD");
    expect(() => projectDraftPrice("2000", "ZMW", "USD", null)).toThrow();
    expect(() => projectDraftPrice("2000", "ZMW", "CFA", 600)).toThrow();
  });
});
