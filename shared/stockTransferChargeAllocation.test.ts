import { describe, expect, it } from "vitest";
import { allocateTransferChargeCosts, estimateTransferIssueValue } from "./stockTransferChargeAllocation";

describe("Stock Transfer Order charge allocation", () => {
  it("adds $2.50 per bale to receipts without changing the source values", () => {
    const plan = allocateTransferChargeCosts(
      [
        { itemId: 1, sourceId: 10, quantity: 200, sourceValue: "6000.00" },
        { itemId: 2, sourceId: 10, quantity: 250, sourceValue: "11250.00" },
        { itemId: 3, sourceId: 20, quantity: 150, sourceValue: "3000.00" },
      ],
      "1500.00"
    );
    expect(plan).toMatchObject({
      quantity: "600",
      surchargePerBale: "2.5000000",
      sourceValue: "20250.00",
      receivedValue: "21750.00",
    });
    expect(plan?.lines.map((line) => [line.sourceValue, line.receivedRate])).toEqual([
      ["6000.00", "32.5000000"],
      ["11250.00", "47.5000000"],
      ["3000.00", "22.5000000"],
    ]);
  });

  it("groups the same article from multiple sources and uses the destination's stored value", () => {
    const plan = allocateTransferChargeCosts(
      [
        { itemId: 1, sourceId: 20, quantity: 2, sourceValue: "50.00" },
        { itemId: 1, sourceId: 10, quantity: 1, sourceValue: "10.00" },
      ],
      "0.03",
      new Map([[1, { quantity: 3, value: "41.99" }]])
    );
    expect(plan?.destinations).toEqual([
      {
        itemId: 1,
        receivedQuantity: "3",
        receivedValue: "60.03",
        projectedQuantity: "6",
        projectedValue: "102.02",
        projectedRate: "17.0033333",
      },
    ]);
  });

  it("allocates every cent deterministically without negative shares", () => {
    const lines = [1, 2, 3, 4].map((itemId) => ({ itemId, sourceId: 1, quantity: 1, sourceValue: "10.00" }));
    const plan = allocateTransferChargeCosts(lines, "0.02");
    expect(plan).toEqual(allocateTransferChargeCosts([...lines].reverse(), "0.02"));
    expect(plan?.lines.map((line) => line.chargeValue)).toEqual(["0.01", "0.00", "0.01", "0.00"]);
    expect(plan?.receivedValue).toBe("40.02");
  });

  it("leaves uncharged receipts at cost, and does not invent a rate for a short destination", () => {
    const lines = [{ itemId: 1, sourceId: 10, quantity: 4.125, sourceValue: "123.45" }];
    expect(allocateTransferChargeCosts(lines, "0")?.receivedValue).toBe("123.45");
    expect(
      allocateTransferChargeCosts(lines, "1.00", new Map([[1, { quantity: -1, value: "-30.00" }]]))?.destinations[0]
    ).toMatchObject({ projectedQuantity: null, projectedValue: null, projectedRate: null });
  });

  it("rejects empty, duplicated, invalid and sub-precision inputs", () => {
    const line = { itemId: 1, sourceId: 10, quantity: 1, sourceValue: "1.00" };
    expect(allocateTransferChargeCosts([], "1")).toBeNull();
    expect(allocateTransferChargeCosts([line, line], "1")).toBeNull();
    expect(allocateTransferChargeCosts([line], "-1")).toBeNull();
    expect(allocateTransferChargeCosts([line], "0.001")).toBeNull();
    expect(allocateTransferChargeCosts([{ ...line, quantity: 1.0001 }], "1")).toBeNull();
    expect(allocateTransferChargeCosts([{ ...line, sourceValue: "NaN" }], "1")).toBeNull();
  });

  it("preserves source residual cents and does not guess negative-stock or missing values", () => {
    const row = { quantity: 3, rate: 3.33, value: 10 };
    expect(estimateTransferIssueValue(row, 1)).toBe("3.33");
    expect(estimateTransferIssueValue(row, 3)).toBe("10.00");
    expect(estimateTransferIssueValue(row, 4)).toBeNull();
    expect(estimateTransferIssueValue(undefined, 1)).toBeNull();
  });
});
