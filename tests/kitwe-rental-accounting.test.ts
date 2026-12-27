import { afterEach, describe, expect, it, vi } from "vitest";
import { attachKitweAccrualFx } from "../server/services/rental/kitweAccrualFx";
import { calculateErpRentalPositions } from "../server/services/rental/erpRentalPositionMath";
import type { AccrualPassPosting } from "../server/services/rental/shared/accrual-posting";
import { transactionOver } from "./helpers/fakeClientTransaction";

vi.mock("../server/services/rental/rentalPaymentRate", () => ({
  recordedRentalPaymentRate: vi.fn(async () => "22"),
}));

/** A real transaction for paths that never reach the database. */
const unusedTransaction = () =>
  transactionOver(() => {
    throw new Error("unexpected statement");
  });

function input(overrides: Partial<AccrualPassPosting> = {}): AccrualPassPosting {
  return {
    companyId: 19,
    module: "ERP",
    kitweContractId: 52,
    pass: "accrual",
    currency: "ZMW",
    voucherDate: "2027-01-01",
    description: "fixture",
    ledgerRowIds: [20],
    options: {},
    lines: [
      { ledgerAccountId: 1, debit: "13000" },
      { ledgerAccountId: 2, credit: "13000" },
    ],
    ...overrides,
  };
}

describe("Kitwe scoped rent accounting", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("attaches ZMW and the dated rate to both balanced native lines", async () => {
    vi.stubEnv("KITWE_CALENDAR_RENT_20261202_RECONCILED", "true");
    const result = await attachKitweAccrualFx(await unusedTransaction(), input());
    expect(result.exchangeRate).toBe("22");
    expect(result.lines.map((line) => line.transaction)).toEqual([
      { currency: "ZMW", rate: "22", amount: expect.anything() },
      { currency: "ZMW", rate: "22", amount: expect.anything() },
    ]);
    expect(result.lines.map((line) => line.transaction?.amount?.toString())).toEqual(["13000", "13000"]);
  });

  it("fails closed for another company, mismatched currency, or missing activation", async () => {
    vi.stubEnv("KITWE_CALENDAR_RENT_20261202_RECONCILED", "true");
    await expect(attachKitweAccrualFx(await unusedTransaction(), input({ companyId: 18 }))).rejects.toThrow(
      "KITWE_RENT_FX_SCOPE_INVALID"
    );
    await expect(attachKitweAccrualFx(await unusedTransaction(), input({ kitweContractId: 53 }))).rejects.toThrow(
      "KITWE_RENT_FX_SCOPE_INVALID"
    );
    vi.stubEnv("KITWE_CALENDAR_RENT_20261202_RECONCILED", "false");
    await expect(attachKitweAccrualFx(await unusedTransaction(), input())).rejects.toThrow(
      "KITWE_RENT_FX_SCOPE_INVALID"
    );
  });

  it("rejects prepaid recognition if multiple booked rates cannot be reconciled", async () => {
    vi.stubEnv("KITWE_CALENDAR_RENT_20261202_RECONCILED", "true");
    const tx = await transactionOver(() => ({ rows: [{ rate: "21.5" }, { rate: "22" }] }));
    await expect(attachKitweAccrualFx(tx, input({ pass: "prepaid-recognition" }))).rejects.toThrow(
      "KITWE_RENT_PREPAY_BOOKED_RATE_NOT_UNIQUE"
    );
  });

  it("converts only the Kitwe ZMW payable before summing it with USD", () => {
    const contracts = [
      { id: 52, currency: "ZMW", startDate: "2026-11-15" },
      { id: 53, currency: "USD", startDate: "2026-11-15" },
    ];
    expect(
      calculateErpRentalPositions(
        contracts,
        new Map([
          [52, 13000],
          [53, 2100],
        ]),
        [],
        0,
        { kitweZmwRate: "22" }
      )
    ).toEqual({
      rentPayable: 2690.91,
      prepaidRent: 0,
    });
    expect(
      calculateErpRentalPositions(
        contracts,
        new Map([
          [52, 6500],
          [53, 1050],
        ]),
        [
          { contractId: 52, paid: 6500 },
          { contractId: 53, paid: 1050 },
        ],
        0
      )
    ).toEqual({
      rentPayable: 0,
      prepaidRent: 0,
    });
  });
});
