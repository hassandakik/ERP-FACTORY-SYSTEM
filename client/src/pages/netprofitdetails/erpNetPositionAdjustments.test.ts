import { describe, expect, it } from "vitest";
import { getErpNetPositionAdjustments } from "./erpNetPositionAdjustments";

const report = { onUsTotal: 7317724.18, netPosition: 6938.63, netPositionLabel: "Net Position" };
describe("server-owned ERP net position", () => {
  it("never adds stock losses or already included GC cash a second time", () => {
    const result = getErpNetPositionAdjustments({ ...report, stockAdjustmentNet: -304.35 }, 660);
    expect(result.onUsTotal).toBe(report.onUsTotal);
    expect(result.netPos).toBe(report.netPosition);
    expect(result.adjustment).toBe(-304.35);
    expect(result.rows).toEqual([]);
  });
  it("preserves gains and signed GC reductions without changing totals", () => {
    const result = getErpNetPositionAdjustments({ ...report, stockAdjustmentNet: 50 }, -100);
    expect(result.netPos).toBe(report.netPosition);
    expect(result.adjustment).toBe(50);
    expect(result.rows).toEqual([]);
  });
  it("keeps the server report authoritative when voucher details are unavailable", () => {
    const result = getErpNetPositionAdjustments(report, undefined);
    expect(result.netPos).toBe(report.netPosition);
    expect(result.gcAvailable).toBe(false);
  });
});
