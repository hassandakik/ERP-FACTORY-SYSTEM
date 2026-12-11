import { describe, expect, it } from "vitest";
import { linkedLineAmount, sumLinkedAmounts } from "../shared/linkedPurchaseOrderAmounts";

describe("linked PO edit previews", () => {
  it("rounds each line half up with the same precision from either company", () => {
    expect(linkedLineAmount("1.005", "1.00")).toBe("1.01");
    expect(linkedLineAmount("0.125", "0.04")).toBe("0.01");
    expect(linkedLineAmount("0.124", "0.04")).toBe("0.00");
    expect(linkedLineAmount("123.456", "12.34")).toBe("1523.45");
  });
  it("rejects invalid and unsupported quantity/rate precision", () => {
    for (const q of ["", "0", "-1", "1.0001", "1e3", "10000000000"])
      expect(linkedLineAmount(q, "1")).toBeNull();
    for (const rate of ["", "-1", "0.001", "10000000000"])
      expect(linkedLineAmount("1", rate)).toBeNull();
  });
  it("adds exact posted cents and discounts", () => {
    expect(sumLinkedAmounts(["0.10", "0.20", "-0.01"])).toBe("0.29");
    expect(sumLinkedAmounts(["-2.50", "1.00"])).toBe("-1.50");
    expect(sumLinkedAmounts(["1000000000000000.01", "0.01"])).toBe("1000000000000000.02");
    expect(sumLinkedAmounts(["1.001"])).toBeNull();
  });
});
