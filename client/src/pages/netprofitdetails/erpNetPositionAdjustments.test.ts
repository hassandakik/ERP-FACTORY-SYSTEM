import { describe, expect, it } from "vitest";
import { getErpNetPositionAdjustments } from "./erpNetPositionAdjustments";

const report = { onUsTotal: 7317064.18, netPosition: 7598.63, netPositionLabel: "Net Position" };

describe("shared ERP net position reporting adjustments", () => {
  it("reconciles the dashboard with the adjusted details for stock loss and GC movement", () => {
    const result = getErpNetPositionAdjustments({ ...report, stockAdjustmentNet: -304.35 }, 660);
    expect(result.onUsTotal).toBe(7318028.53);
    expect(result.netPos).toBe(6634.28);
    expect(result.rows.map(row => row.value)).toEqual([660, 304.35]);
    expect(result.netPositionLabel).toBe("Adjusted Net Position");
  });

  it("does not double count a gain, and permits a signed GC reduction", () => {
    const result = getErpNetPositionAdjustments({ ...report, stockAdjustmentNet: 50 }, -100);
    expect(result.netPos).toBe(7698.63);
    expect(result.rows.map(row => row.value)).toEqual([-100]);
  });

  it("leaves an unadjusted report unchanged and reports unavailable GC data", () => {
    const result = getErpNetPositionAdjustments(report, undefined);
    expect(result.netPos).toBe(report.netPosition);
    expect(result.onUsTotal).toBe(report.onUsTotal);
    expect(result.rows).toEqual([]);
    expect(result.gcAvailable).toBe(false);
  });
});
