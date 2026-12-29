import { describe, expect, it } from "vitest";
import { replayPartialReturnHistory } from "../server/services/intercompany/partialReturnHistoricalReplay";

const fixture = {
  opening: { quantity: "1", value: "50" },
  amended: { quantity: "3", value: "75" },
  current: { quantity: "3", value: "90" },
  steps: [
    { id: 1, type: "receipt" as const, quantity: "4", value: "100" },
    { id: 2, type: "sale" as const, quantity: "1", value: "30", sale: { id: 1, revenue: "60", cost: "30" } },
    { id: 3, type: "return" as const, quantity: "1", value: "30" },
  ],
};
describe("historical linked receipt replay", () => {
  it("reproduces original stock and recomputes only carrying value and COGS", () => {
    expect(replayPartialReturnHistory(fixture)).toMatchObject({
      quantity: "3.000",
      oldInventory: "90.00",
      newInventory: "93.75",
      inventoryDelta: "3.75",
      cogsDelta: "1.25",
      changes: [{ saleLineId: 1, oldCost: "30.00", newCost: "31.25", revenue: "60.00", newProfit: "28.75" }],
    });
  });
  it("refuses unrecorded downstream quantity changes", () => {
    expect(() => replayPartialReturnHistory({ ...fixture, current: { quantity: "2", value: "60" } })).toThrow(
      "UNRECONCILED_CURRENT_STOCK"
    );
  });
  it("refuses a recorded sale lacking COGS proof", () => {
    expect(() =>
      replayPartialReturnHistory({
        ...fixture,
        steps: [fixture.steps[0], { ...fixture.steps[1], sale: undefined }, fixture.steps[2]],
      })
    ).toThrow("UNPROVEN_SALE_OR_COGS");
  });
  it("refuses an exact cost mismatch", () => {
    expect(() =>
      replayPartialReturnHistory({
        ...fixture,
        steps: [fixture.steps[0], { ...fixture.steps[1], value: "30.01" }, fixture.steps[2]],
      })
    ).toThrow("RECORDED_MOVEMENT_VALUE_MISMATCH");
  });
});

it("reuses ERP remaining-stock half-cent rounding and preserves cost memory", () => {
  expect(
    replayPartialReturnHistory({
      opening: { quantity: "1", value: "5.00", rate: "5.0000000" },
      amended: { quantity: "1", value: "5.01" },
      current: { quantity: "1", value: "5.01", rate: "5.0050000" },
      steps: [
        { id: 1, type: "receipt", quantity: "1", value: "5.01" },
        { id: 2, type: "sale", quantity: "1", value: "5.00", sale: { id: 1, cost: "5.00", revenue: "10.00" } },
      ],
    })
  ).toMatchObject({
    oldInventory: "5.01",
    newInventory: "5.01",
    oldRate: "5.0050000",
    newRate: "5.0050000",
    changes: [{ oldCost: "5.00", newCost: "5.00" }],
  });
});
