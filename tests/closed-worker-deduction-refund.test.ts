import { describe, it, expect } from "vitest";
import { reviewWorkerDeductionRefund } from "../server/services/payroll/closedWorkerDeductionRefund";
describe("closed worker deduction refund evidence", () => {
  const rows = [
    { id: 1, amount: "10.00" },
    { id: 2, amount: "15.00" },
  ];
  it("allows an exact linked refund and later adjustment within the original amount", () => {
    expect(reviewWorkerDeductionRefund("25.00", "25.00", "0.00", rows)).toEqual({
      sourceIds: [1, 2],
      before: "25.00",
      after: "0.00",
    });
    expect(reviewWorkerDeductionRefund("25.00", "0.00", "12.00", rows).after).toBe("12.00");
  });
  it("refuses missing, duplicate, mismatched and invented deductions", () => {
    for (const bad of [[], [rows[0]], [rows[0], rows[0]]])
      expect(() => reviewWorkerDeductionRefund("25.00", "25.00", "10.00", bad)).toThrow();
    expect(() => reviewWorkerDeductionRefund("25.00", "25.00", "26.00", rows)).toThrow();
    expect(() => reviewWorkerDeductionRefund("25.00", "25.00", "1.001", rows)).toThrow();
  });
});
