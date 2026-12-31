/** "Paid through" stops at the first month that is not fully paid; the next payment is due on that month's date. */
import { describe, expect, it } from "vitest";
import { rentalPaymentCoverage } from "../server/routes/rental/units-contracts/rentalPaymentCoverage";

type Contract = Parameters<typeof rentalPaymentCoverage>[0];
const contract = (over: Partial<Contract> = {}): Contract =>
  ({
    id: 900001,
    startDate: "2026-01-10",
    endDate: null,
    rentalAmount: "100",
    billingPolicy: "ANNIVERSARY",
    ...over,
  }) as Contract;
const paid = (month: number, amount: string) => ({
  year: 2026,
  month,
  expectedAmount: "100",
  effectivePaidAmount: amount,
});

describe("rental paid-through dates", () => {
  it("covers the months paid in full and stops at a partly paid one", () => {
    expect(rentalPaymentCoverage(contract(), [])).toEqual({ paidThrough: null, nextPaymentDueDate: "2026-01-10" });
    expect(rentalPaymentCoverage(contract(), [paid(1, "100"), paid(2, "100"), paid(3, "99.99")])).toEqual({
      paidThrough: "2026-03-09",
      nextPaymentDueDate: "2026-03-10",
    });
  });

  it("does not skip an unpaid month because a later one is paid", () => {
    expect(rentalPaymentCoverage(contract(), [paid(1, "100"), paid(3, "100")])).toEqual({
      paidThrough: "2026-02-09",
      nextPaymentDueDate: "2026-02-10",
    });
  });

  it("ends with the lease, with no payment due after it", () => {
    expect(rentalPaymentCoverage(contract({ endDate: "2026-01-31" }), [paid(1, "100")])).toEqual({
      paidThrough: "2026-01-31",
      nextPaymentDueDate: null,
    });
  });
});
