// Extracted from ./useFactoryCustomersState.ts
import type { Customer } from "./factorycustomers/types";

export function summarizeFactoryCustomerBalances(customers: Customer[]) {
  // Display-only summaries of the existing API amounts. The API supplies an
  // unsigned magnitude and a separate debit/credit side; never infer the
  // accounting side from the amount's sign or use these sums for posting.
  const { totalDebit, totalCredit } = customers.reduce(
    (totals, customer) => {
      const amount = Number(customer.balance);
      if (!Number.isFinite(amount) || Math.abs(amount) <= 0.001) return totals;
      if (customer.balanceSide?.toUpperCase() === "DR") totals.totalDebit += Math.abs(amount);
      if (customer.balanceSide?.toUpperCase() === "CR") totals.totalCredit += Math.abs(amount);
      return totals;
    },
    { totalDebit: 0, totalCredit: 0 }
  );
  return { totalDebit, totalCredit };
}
