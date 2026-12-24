/**
 * moneyString replaced 16 local copies of `value.toDecimalPlaces(2, ROUND_HALF_UP).toFixed(2)`
 * in the accounting services. This compares the two, so stored amounts cannot move by a cent.
 */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { MoneyDecimal, moneyString } from "../server/lib/money";

const localCopy = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

const EDGES = [
  "0",
  "-0",
  "0.004",
  "0.005",
  "-0.004",
  "-0.005",
  "1.005",
  "2.675",
  "-2.675",
  "0.015",
  "999999999999999999.995",
  "-999999999999999999.995",
  "123456789012345678.90",
  "0.0000001",
  "33.33333333333333333333333333",
];

describe("moneyString against the local copies it replaced", () => {
  it.each(EDGES)("agrees on %s, whichever Decimal made the amount", (text) => {
    expect(moneyString(new Decimal(text))).toBe(localCopy(new Decimal(text)));
    expect(moneyString(new MoneyDecimal(text))).toBe(localCopy(new MoneyDecimal(text)));
  });

  it("agrees on products and quotients around every half cent", () => {
    for (let step = -4000; step <= 4000; step += 1) {
      const amount = new Decimal(step).dividedBy(2000).plus(new Decimal(step).dividedBy(7));
      const half = new Decimal(step).times("0.005");
      expect(moneyString(amount)).toBe(localCopy(amount));
      expect(moneyString(half)).toBe(localCopy(half));
    }
  });
});
