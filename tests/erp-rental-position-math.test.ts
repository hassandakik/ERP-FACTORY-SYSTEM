import { describe, expect, it } from "vitest";
import {
  calculateErpRentalPositions,
  expectedTenantRentByContract,
} from "../server/services/rental/erpRentalPositionMath";

const contracts = [
  { id: 1, currency: "USD", startDate: "2026-01-20" },
  { id: 2, currency: "CFA", startDate: "2026-01-31" },
];

describe("ERP rental position projection", () => {
  it("includes only due billing periods, clamps month-end and ignores unrelated contracts", () => {
    const rows = [
      { contractId: 1, year: 2026, month: 2, expectedAmount: "100" },
      { contractId: 2, year: 2026, month: 2, expectedAmount: "60000" },
      { contractId: 2, year: 2026, month: 3, expectedAmount: "60000" },
      { contractId: 99, year: 2026, month: 1, expectedAmount: "5000" },
    ];
    const before = expectedTenantRentByContract(contracts, rows, "2026-02-27");
    expect(before.get(1)?.toString()).toBe("100");
    expect(before.has(2)).toBe(false);
    const after = expectedTenantRentByContract(contracts, rows, "2026-02-28");
    expect(after.get(2)?.toString()).toBe("60000");
    expect(after.has(99)).toBe(false);
  });

  it("keeps prepaid and payable positions gross and uses the supplied report CFA rate", () => {
    const due = new Map([
      [1, "100.00"],
      [2, "60000"],
    ]);
    expect(calculateErpRentalPositions(contracts, due, [{ contractId: 1, paid: "125.01" }], 600)).toEqual({
      prepaidRent: 25.01,
      rentPayable: 100,
    });
  });

  it("converts a genuine ZMW advance to USD without changing settled native balances", () => {
    const zmwContracts = [{ id: 9001, currency: "ZMW", startDate: "2026-11-15" }];
    expect(
      calculateErpRentalPositions(zmwContracts, new Map([[9001, "19500"]]), [{ contractId: 9001, paid: "21650" }], 1, {
        nativeRatesByContract: new Map([[9001, "21.50"]]),
      })
    ).toEqual({ prepaidRent: 100, rentPayable: 0 });
  });
});

import { withBookedRent } from "../server/services/rental/maliBookedPosition";
it("keeps booked USD and converts only ordinary CFA balances when the company rate is absent", () => {
  const other = calculateErpRentalPositions(contracts, new Map([[2, 62300]]), [], 0, {
    nativeRatesByContract: new Map([[2, "623"]]),
  });
  expect(withBookedRent(other, { months: [1], payments: [2], prepaid: "9480.76", payable: "0" })).toEqual({
    prepaidRent: 9480.76,
    rentPayable: 100,
  });
  expect(withBookedRent(other)).toEqual(other);
});
