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

/** Inclusive occupancy dates for an allocated rental period. The next billing
 * date defines the end, including short months and calendar-month leases. */
export function rentalPeriodDates(
  contract: BillingScheduleContract & { endDate?: string | Date | null },
  year: number,
  month: number
): { periodStart: string | null; periodEnd: string | null } {
  const empty = { periodStart: null, periodEnd: null };
  if (!Number.isInteger(year) || year < 1000 || year > 9998 || !Number.isInteger(month) || month < 1 || month > 12)
    return empty;
  const iso = (value: string | Date) =>
    typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  const start = iso(contract.startDate);
  const end = contract.endDate ? iso(contract.endDate) : null;
  const schedule = contractBillingSchedule(contract);
  const due = schedule.dueDate(year, month);
  const next = schedule.dueDate(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1);
  const last = new Date(next + "T00:00:00Z");
  if (!Number.isFinite(last.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return empty;
  last.setUTCDate(last.getUTCDate() - 1);
  const lastDay = last.toISOString().slice(0, 10);
  const periodStart = due < start ? start : due;
  const periodEnd = end && end < lastDay ? end : lastDay;
  return periodStart <= periodEnd ? { periodStart, periodEnd } : empty;
}
