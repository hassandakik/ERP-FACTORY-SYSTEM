import { describe, expect, it } from "vitest";
import { factoryFxDisplayTotal } from "./factoryFxDisplayTotal";

describe("Factory Net Position FX wallet display", () => {
  it("shows the current USD value without altering additive book rows or FX gain", () => {
    const wallet = { value: 97135.96, fxWalletCurrentUsd: 97528.48 };
    const gain = { value: 392.52 };
    expect(factoryFxDisplayTotal([wallet])).toBe(97528.48);
    expect(factoryFxDisplayTotal([wallet, { value: 100 }])).toBeCloseTo(97628.48, 2);
    expect(wallet.value + gain.value).toBeCloseTo(97528.48, 2);
    expect(wallet.value).toBe(97135.96);
  });

  it("does not show another valuation when already current, missing or invalid", () => {
    expect(factoryFxDisplayTotal([{ value: 97528.48, fxWalletCurrentUsd: 97528.48 }])).toBeUndefined();
    expect(factoryFxDisplayTotal([{ value: 97135.96 }])).toBeUndefined();
    expect(factoryFxDisplayTotal([{ value: 97135.96, fxWalletCurrentUsd: NaN }])).toBeUndefined();
  });

  it("also shows current value when the EUR rate causes an FX loss", () => {
    const wallet = { value: 97135.96, fxWalletCurrentUsd: 95786.9 };
    expect(factoryFxDisplayTotal([wallet])).toBe(95786.9);
    expect(wallet.value - 1349.06).toBeCloseTo(95786.9, 2);
  });
});
