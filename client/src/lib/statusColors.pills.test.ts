import { describe, expect, it } from "vitest";
import { stockMovementPillClass, tonePillClass, userRolePillClass, voucherTypePillClass } from "./statusColors";

describe("shared pills", () => {
  it("gives a role the same pill whatever its letter case", () => {
    expect(userRolePillClass("ERP Tester")).toBe(tonePillClass("cyan"));
    expect(userRolePillClass("owner")).toBe(userRolePillClass("Owner"));
    expect(userRolePillClass(null)).toBe(tonePillClass("neutral"));
  });

  it("tells stock that came in from stock that left", () => {
    expect(stockMovementPillClass("Transfer In from Lubumbashi")).toBe(tonePillClass("emerald"));
    expect(stockMovementPillClass("Transfer Out")).toBe(tonePillClass("amber"));
    expect(stockMovementPillClass("Sale")).toBe(tonePillClass("red"));
    expect(stockMovementPillClass("Something new")).toBe(tonePillClass("neutral"));
  });

  it("knows the short voucher types of a location's list", () => {
    expect(voucherTypePillClass("ST")).toBe(voucherTypePillClass("Stock Transfer"));
    expect(voucherTypePillClass("PO Offload")).toBe(tonePillClass("amber"));
  });
});
