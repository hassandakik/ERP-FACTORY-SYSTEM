/**
 * rentalPeriodService.ts
 *
 * Single authoritative source for all rental billing-day and effective-date
 * calculations.  Every function accepts explicit date strings (YYYY-MM-DD) so
 * there is no hidden reliance on server-local time.
 */

import { toMoney, type MoneyInput } from "../../lib/money";

export type RentalBillingTerms = {
  billingPolicy?: "ANNIVERSARY" | "CALENDAR_MONTH" | null;
  startDate?: string | Date | null;
  openingAmount?: MoneyInput | null;
  openingProration?: "ACTUAL_DAYS" | null;
};

export function rentalBillingTerms(contract: {
  billingPolicy?: string | null;
  openingProration?: string | null;
  openingAmount?: MoneyInput | null;
  startDate?: string | Date | null;
}): RentalBillingTerms {
  return {
    billingPolicy: contract.billingPolicy === "CALENDAR_MONTH" ? "CALENDAR_MONTH" : "ANNIVERSARY",
    openingProration: contract.openingProration === "ACTUAL_DAYS" ? "ACTUAL_DAYS" : null,
    openingAmount: contract.openingAmount,
    startDate: contract.startDate,
  };
}

function calendarTerms(terms?: RentalBillingTerms): boolean {
  return terms?.billingPolicy === "CALENDAR_MONTH";
}

function isoDate(value: string | Date): string {
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

function isOpeningPeriod(year: number, month: number, terms?: RentalBillingTerms): boolean {
  if (!terms?.startDate) return false;
  const start = new Date(`${isoDate(terms.startDate)}T00:00:00Z`);
  return start.getUTCFullYear() === year && start.getUTCMonth() + 1 === month;
}

// Reviewed calendar-month terms for Zambia ERP Kitwe House (52) and Shop (53).
// The occupancy start stays 2026-11-15. Release together with the verified
// historical allocation and recognition correction for both leases.
export function isKitweCalendarMonthContract(contractId?: number): boolean {
  // Fail closed until the historical correction and accounting checks have
  // been completed. Merging the code must not change the production schedule.
  return process.env.KITWE_CALENDAR_RENT_20261202_RECONCILED === "true" && (contractId === 52 || contractId === 53);
}

export function getRentalPeriodExpectedAmount(
  contractId: number,
  year: number,
  month: number,
  rent: MoneyInput,
  terms?: RentalBillingTerms
): string {
  const amount = toMoney(rent);
  if (calendarTerms(terms) && isOpeningPeriod(year, month, terms)) {
    if (terms?.openingAmount !== null && terms?.openingAmount !== undefined) {
      return toMoney(terms.openingAmount).toDecimalPlaces(2).toFixed(2);
    }
    if (terms?.startDate && terms.openingProration === "ACTUAL_DAYS") {
      const start = new Date(`${isoDate(terms.startDate)}T00:00:00Z`);
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const occupiedDays = daysInMonth - start.getUTCDate() + 1;
      return amount.times(occupiedDays).div(daysInMonth).toDecimalPlaces(2).toFixed(2);
    }
  }
  return (isKitweCalendarMonthContract(contractId) && year === 2026 && month === 11 ? amount.div(2) : amount)
    .toDecimalPlaces(2)
    .toFixed(2);
}

/**
 * Returns the billing day-of-month derived from the contract's start date.
 * The start date is treated as UTC so a 2026-07-20 start always yields 20,
 * regardless of the server's local timezone.
 */
export function getRentalBillingDay(startDate: string | Date, contractId?: number, terms?: RentalBillingTerms): number {
  if (calendarTerms(terms) || isKitweCalendarMonthContract(contractId)) return 1;
  const d = typeof startDate === "string" ? new Date(startDate + "T00:00:00Z") : startDate;
  return d.getUTCDate();
}

/**
 * Returns the contract's first allocatable rental period.
 * A payment may be received before the contract starts, but it must never be
 * allocated to a month before this year/month.
 */
export function getRentalContractStartPeriod(startDate: string | Date): { year: number; month: number } {
  const d = typeof startDate === "string" ? new Date(startDate + "T00:00:00Z") : startDate;
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/**
 * Clamps an allocation period so it can never precede the contract start
 * period. This is intentionally month-based because rental allocations are
 * stored by (year, month), while the billing day is handled separately.
 */
export function clampRentalPeriodToContractStart(
  year: number,
  month: number,
  startDate: string | Date
): { year: number; month: number } {
  const start = getRentalContractStartPeriod(startDate);
  if (year < start.year || (year === start.year && month < start.month)) return start;
  return { year, month };
}

/**
 * Returns the exact due date (YYYY-MM-DD) for a given (year, month, billingDay).
 * If billingDay is greater than the last day of the month (e.g. 31 in February),
 * the last calendar day of that month is used instead.
 * For calendar-month terms, the opening period (the month of terms.startDate)
 * is due on the move-in date itself.
 */
export function getRentalPeriodDueDate(
  year: number,
  month: number,
  billingDay: number,
  contractId?: number,
  terms?: RentalBillingTerms
): string {
  if (calendarTerms(terms) && terms?.startDate && isOpeningPeriod(year, month, terms)) {
    return isoDate(terms.startDate);
  }
  if (isKitweCalendarMonthContract(contractId) && year === 2026 && month === 11) return "2026-11-15";
  // Last day of the target month
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate(); // month is 1-based; Date(y, m, 0) = last day of month m-1 in 0-based = month in 1-based
  const effectiveDay = Math.min(billingDay, lastDay);
  const mm = String(month).padStart(2, "0");
  const dd = String(effectiveDay).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/**
 * Returns true when the rental period (year, month) is due as of asOfDate.
 * A period is due when its billing date (the billingDay-th of that month, or
 * month-end if the month is shorter) has arrived — i.e. asOfDate >= dueDate.
 *
 * NEVER uses `year <= currentYear && month <= currentMonth` alone, because
 * that would incorrectly include e.g. July when today is July 16 and the
 * billing day is 20.
 */
export function isRentalPeriodDue(
  year: number,
  month: number,
  billingDay: number,
  asOfDate: string,
  contractId?: number
): boolean {
  const dueDate = getRentalPeriodDueDate(year, month, billingDay, contractId);
  return asOfDate >= dueDate;
}

/**
 * Returns true when a payment dated paymentDate is effective as of asOfDate.
 * A payment is effective when its date is on or before the as-of date.
 */
export function isPaymentEffective(paymentDate: string, asOfDate: string): boolean {
  return paymentDate <= asOfDate;
}

/**
 * Returns today's date as YYYY-MM-DD in UTC.
 * Use this only when no req object is available (e.g. scripts, schedulers).
 * In request handlers, always use getClientDate(req) instead.
 */
export function getUtcTodayString(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns all year/month periods between two dates (inclusive), as UTC.
 * Useful for building allocation slots.
 */
export function getMonthRange(
  fromYear: number,
  fromMonth: number,
  toYear: number,
  toMonth: number
): Array<{ year: number; month: number }> {
  const periods: Array<{ year: number; month: number }> = [];
  let y = fromYear,
    m = fromMonth;
  while (y < toYear || (y === toYear && m <= toMonth)) {
    periods.push({ year: y, month: m });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (periods.length > 600) break;
  }
  return periods;
}

/**
 * Returns the year/month periods between a contract start and an as-of date
 * for which a billing row should exist (periods whose due date <= asOfDate).
 */
export function getDuePeriods(
  startDate: string,
  billingDay: number,
  asOfDate: string,
  contractId?: number,
  terms?: RentalBillingTerms
): Array<{ year: number; month: number; dueDate: string }> {
  const start = new Date(startDate + "T00:00:00Z");
  const startYear = start.getUTCFullYear();
  const startMonth = start.getUTCMonth() + 1;

  const asOf = new Date(asOfDate + "T00:00:00Z");
  const asOfYear = asOf.getUTCFullYear();
  const asOfMonth = asOf.getUTCMonth() + 1;

  // The opening period is always anchored to this schedule's own start date.
  const termsWithStart = terms ? { ...terms, startDate } : undefined;
  const result: Array<{ year: number; month: number; dueDate: string }> = [];
  let y = startYear,
    m = startMonth;

  while (y < asOfYear || (y === asOfYear && m <= asOfMonth)) {
    const dueDate = getRentalPeriodDueDate(y, m, billingDay, contractId, termsWithStart);
    if (dueDate <= asOfDate) {
      result.push({ year: y, month: m, dueDate });
    }
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (result.length > 600) break;
  }
  return result;
}
