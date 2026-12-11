/**
 * Contract-aware rental due dates for the accrual passes: each contract's
 * stored billing terms (anniversary or calendar month, opening period) decide
 * when one of its monthly periods falls due.
 */
import {
  getRentalBillingDay,
  getRentalPeriodDueDate,
  rentalBillingTerms,
} from "../../../services/rental/rentalPeriodService";
import { propertyContracts } from "@shared/schema";

/** The contract columns rentalBillingTerms reads, for a contract select. */
export const contractBillingTermColumns = {
  billingPolicy: propertyContracts.billingPolicy,
  openingProration: propertyContracts.openingProration,
  openingAmount: propertyContracts.openingAmount,
};

type DueDateContract = Parameters<typeof rentalBillingTerms>[0] & { id: number; startDate: string | Date };
type PeriodRow = { year: number; month: number; contractId: number };

/**
 * Returns a lookup giving the due date (YYYY-MM-DD) of a ledger row's period
 * under its contract's billing terms, or null when the row's contract is not
 * among `contracts`.
 */
export function contractPeriodDueDates(contracts: readonly DueDateContract[]): (row: PeriodRow) => string | null {
  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const billingDayByContract = new Map(
    contracts.map((c) => [c.id, getRentalBillingDay(c.startDate, c.id, rentalBillingTerms(c))])
  );
  return (row) => {
    const contract = contractById.get(row.contractId);
    if (!contract) return null;
    const billingDay = billingDayByContract.get(row.contractId) ?? 1;
    return getRentalPeriodDueDate(row.year, row.month, billingDay, row.contractId, rentalBillingTerms(contract));
  };
}
