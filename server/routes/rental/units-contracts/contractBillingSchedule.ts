/**
 * Per-contract billing schedule for the rental read routes: the contract's
 * stored billing terms (anniversary or calendar month, opening period) bound
 * to its billing day, so every read computes due dates the same way.
 */
import {
  getRentalBillingDay,
  getRentalPeriodDueDate,
  rentalBillingTerms,
  type RentalBillingTerms,
} from "../../../services/rental/rentalPeriodService";
import type { MoneyInput } from "../../../lib/money";

import { computeNextBillingDate } from "./_helpers";

import { rentalExpectedDue, type BillingScheduleContract } from "../../../services/rental/rentalExpectedDue";
export type { BillingScheduleContract } from "../../../services/rental/rentalExpectedDue";
export interface ContractBillingSchedule {
  terms: RentalBillingTerms;
  billingDay: number;
  /** Due date (YYYY-MM-DD) of the rental period (year, month). */
  dueDate(year: number, month: number): string;
  /** Next billing date on or after asOf. */
  nextBillingDate(asOf: string): string;
}

export function contractBillingSchedule(contract: BillingScheduleContract): ContractBillingSchedule {
  const terms = rentalBillingTerms(contract);
  const billingDay = getRentalBillingDay(contract.startDate, contract.id, terms);
  return {
    terms,
    billingDay,
    dueDate: (year, month) => getRentalPeriodDueDate(year, month, billingDay, contract.id, terms),
    nextBillingDate: (asOf) => computeNextBillingDate(billingDay, asOf, contract.id, terms, contract.startDate),
  };
}

/** Rent owed through the requested date, including any unmaterialized periods. */
export function expectedDueAsOf(
  contract: BillingScheduleContract,
  rows: ReadonlyArray<{ year: number; month: number; expectedAmount: MoneyInput }>,
  asOf: string
): number {
  return rentalExpectedDue(contract, rows, asOf).toNumber();
}
