import { describe, it, expect } from "vitest";
import { buildClosedPosPriceState, planClosedPosPriceCorrection } from "../shared/closedPosPriceCorrection";
const original = [{ id: 1, stockItemId: 10, quantity: "10", sellingPrice: "100", totalSales: "1000.00" }];
const change = (price: string) => [{ id: 1, stockItemId: 10, quantity: "10", sellingPrice: price }];
describe("append-only closed POS price corrections", () => {
  it("recognizes a $150 increase and never changes the original", () => {
    const state = buildClosedPosPriceState(original, []);
    const plan = planClosedPosPriceCorrection(state, change("115"));
    expect(plan.delta).toBe("150.00");
    expect(plan.total).toBe("1150.00");
    expect(original[0].totalSales).toBe("1000.00");
  });
  it("is replay-safe and posts only the next difference", () => {
    const state = buildClosedPosPriceState(original, [
      { voucherId: 20, stockItemId: 10, sellingPrice: "115", totalSales: "150.00" },
    ]);
    expect(state.revision).toBe(20);
    expect(planClosedPosPriceCorrection(state, change("115")).deltas).toEqual([]);
    expect(planClosedPosPriceCorrection(state, change("110")).delta).toBe("-50.00");
    expect(planClosedPosPriceCorrection(state, change("100")).delta).toBe("-150.00");
  });
  it("preserves historical cents when a price is unchanged", () => {
    const state = buildClosedPosPriceState([{ ...original[0], sellingPrice: "100.001", totalSales: "1000.00" }], []);
    expect(planClosedPosPriceCorrection(state, change("100.001")).delta).toBe("0.00");
  });
  it("rejects changing quantities, replacing an item, duplicate identities and invalid prices", () => {
    const state = buildClosedPosPriceState(original, []);
    expect(() => planClosedPosPriceCorrection(state, [{ ...change("115")[0], quantity: "11" }])).toThrow();
    expect(() => planClosedPosPriceCorrection(state, [{ ...change("115")[0], stockItemId: 99 }])).toThrow();
    expect(() => planClosedPosPriceCorrection(state, change("Infinity"))).toThrow();
    expect(() => planClosedPosPriceCorrection(state, change("-2"))).toThrow();
    expect(() => buildClosedPosPriceState([...original, { ...original[0], id: 2 }], [])).toThrow();
  });
});
