import { describe, expect, it } from "vitest";

import { sumRows, sumRowsByCurrency } from "./sumRows";

describe("sumRows", () => {
  it("adds numbers and API decimal strings, and counts blanks as nothing", () => {
    const rows = [{ amount: "10.50" }, { amount: 2 }, { amount: null }, { amount: "" }, { amount: "n/a" }];
    expect(sumRows(rows, (row) => row.amount)).toBe(12.5);
  });

  it("does not show binary rounding noise", () => {
    expect(sumRows(["0.1", "0.2"], (amount) => amount)).toBe(0.3);
  });

  it("is zero for no rows", () => {
    expect(sumRows<number>([], (amount) => amount)).toBe(0);
  });
});

describe("sumRowsByCurrency", () => {
  it("never adds two currencies together", () => {
    const rows = [
      { amount: "5", currency: "USD" },
      { amount: "700", currency: "ZMW" },
      { amount: "2.25", currency: "USD" },
    ];
    expect(
      sumRowsByCurrency(
        rows,
        (row) => row.amount,
        (row) => row.currency
      )
    ).toEqual([
      { currency: "USD", total: 7.25 },
      { currency: "ZMW", total: 700 },
    ]);
  });
});
