import { beforeEach, describe, expect, it, vi } from "vitest";

const { select, from, where } = vi.hoisted(() => ({
  select: vi.fn(),
  from: vi.fn(),
  where: vi.fn(),
}));
vi.mock("../../db", () => ({ db: { select } }));

import { attachUpdatedEmployeeBalances } from "../../services/erp-payroll/loadUpdatedEmployeeBalances";

describe("Phase 5 — payroll batch balance projection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    select.mockReturnValue({ from });
    from.mockReturnValue({ where });
  });

  it("reads all employee balances once and preserves request order and missing-row zeros", async () => {
    where.mockResolvedValueOnce([
      { id: 11, currentBalance: "33.75" },
      { id: 12, currentBalance: "-5.00" },
    ]);
    const actual = await attachUpdatedEmployeeBalances(7, [
      { employeeId: 12, reference: "B" },
      { employeeId: 11, reference: "A" },
      { employeeId: 12, reference: "B2" },
      { employeeId: 13, reference: "C" },
    ]);
    expect(actual).toEqual([
      { employeeId: 12, reference: "B", newBalance: -5 },
      { employeeId: 11, reference: "A", newBalance: 33.75 },
      { employeeId: 12, reference: "B2", newBalance: -5 },
      { employeeId: 13, reference: "C", newBalance: 0 },
    ]);
    expect(select).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("skips database reads for an empty or invalid batch", async () => {
    expect(await attachUpdatedEmployeeBalances(7, [])).toEqual([]);
    expect(await attachUpdatedEmployeeBalances(7, [{ employeeId: 0 }])).toEqual([{ employeeId: 0, newBalance: 0 }]);
    expect(select).not.toHaveBeenCalled();
  });
});
