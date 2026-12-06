import { describe, expect, it } from "vitest";
import { stockMovementMonthlyValues } from "@shared/stockMovementMonthlyHeaders";
import { stockMovementDrillValues } from "@shared/stockMovementDrillHeaders";

describe("stock movement column projections", () => {
  it("uses actual sold value for monthly Stock Out and preserves issued-value display rules", () => {
    const month = { monthName: "March", outwardQty: 7, outwardValue: 21, soldQty: 4, soldValue: 40 };
    expect(stockMovementMonthlyValues.outwardQty(month)).toBe("4");
    expect(stockMovementMonthlyValues.outwardRate(month)).toBe("10");
    expect(stockMovementMonthlyValues.outwardValue(month)).toBe("40");
    expect(stockMovementDrillValues.outwardRate({ outwardRate: 9, outwardValue: 18, saleValue: 0 })).toBe("0");
    expect(stockMovementDrillValues.outwardValue({ outwardRate: 9, outwardValue: 18, saleValue: 0 })).toBe("0");
  });
});
