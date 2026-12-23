import {
  getDuePeriods,
  getRentalPeriodExpectedAmount,
  getRentalBillingDay,
  rentalBillingTerms,
} from "./rentalPeriodService";
import { sumMoney, toMoney, type MoneyInput } from "../../lib/money";
export type BillingScheduleContract = Parameters<typeof rentalBillingTerms>[0] & {
  id: number;
  startDate: string | Date;
  rentalAmount: MoneyInput;
};

/** Include due periods that have not yet been materialized by the posting jobs. */
export function rentalExpectedDue(
  contract: BillingScheduleContract,
  rows: ReadonlyArray<{ year: number; month: number; expectedAmount: MoneyInput }>,
  asOf: string
) {
  const terms = rentalBillingTerms(contract);
  const billingDay = getRentalBillingDay(contract.startDate, contract.id, terms);
  const start =
    typeof contract.startDate === "string"
      ? contract.startDate.slice(0, 10)
      : contract.startDate.toISOString().slice(0, 10);
  const stored = new Map(rows.map((row) => [row.year * 100 + row.month, row.expectedAmount]));
  // The ledger is created by the posting jobs. A missing row is still rent
  // due under the contract, just as it is on the read-only statement.
  return sumMoney(
    getDuePeriods(start, billingDay, asOf, contract.id, terms).map((period) => {
      const amount = stored.get(period.year * 100 + period.month);
      return amount !== undefined && !toMoney(amount).isZero()
        ? amount
        : getRentalPeriodExpectedAmount(contract.id, period.year, period.month, contract.rentalAmount, terms);
    })
  );
}
