import type { PeriodFilterValue } from "@/lib/period-filter-types";

export type DateDirection = -1 | 1;
export type DateNavigationUnit = "day" | "week" | "month" | "year";

export interface DateNavigationBounds {
  minDate?: string;
  maxDate?: string;
  requireBoundedRange?: boolean;
}

// Date-only arithmetic in UTC deliberately avoids the browser's timezone and DST.
// The caller continues to own the company-local date and any permitted bounds.
function parseDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return undefined;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : undefined;
}

function formatDate(date: Date): string | undefined {
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return undefined;
  return date.toISOString().slice(0, 10);
}

function monthEnd(date: Date): boolean {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.getUTCDate() === 1;
}

function shiftDate(date: Date, direction: DateDirection, unit: DateNavigationUnit, preserveEnd = false): Date {
  const shifted = new Date(date);
  if (unit === "day" || unit === "week") {
    shifted.setUTCDate(date.getUTCDate() + direction * (unit === "week" ? 7 : 1));
    return shifted;
  }
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + direction * (unit === "year" ? 12 : 1));
  const end = new Date(shifted);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  shifted.setUTCDate(preserveEnd ? end.getUTCDate() : Math.min(date.getUTCDate(), end.getUTCDate()));
  return shifted;
}

function validRange(value: PeriodFilterValue, bounds: DateNavigationBounds): boolean {
  const { fromDate, toDate } = value;
  if (bounds.minDate && !parseDate(bounds.minDate)) return false;
  if (bounds.maxDate && !parseDate(bounds.maxDate)) return false;
  if (bounds.minDate && bounds.maxDate && bounds.minDate > bounds.maxDate) return false;
  if (bounds.requireBoundedRange && (!fromDate || !toDate)) return false;
  if (fromDate && toDate && fromDate > toDate) return false;
  return [fromDate, toDate].every(
    (date) =>
      !date ||
      (parseDate(date) && (!bounds.minDate || date >= bounds.minDate) && (!bounds.maxDate || date <= bounds.maxDate))
  );
}

function customRange(
  fromDate: string | undefined,
  toDate: string | undefined,
  bounds: DateNavigationBounds
): PeriodFilterValue | undefined {
  if (fromDate === undefined || toDate === undefined) return undefined;
  const next: PeriodFilterValue = { fromDate, toDate, preset: "custom" };
  return validRange(next, bounds) ? next : undefined;
}

/** Undefined means the entire step is unavailable. Never truncate a report range. */
export function stepDateRange(
  value: PeriodFilterValue,
  direction: DateDirection,
  unit: DateNavigationUnit,
  bounds: DateNavigationBounds = {}
): PeriodFilterValue | undefined {
  if (value.preset === "all_time" || (!value.fromDate && !value.toDate) || !validRange(value, {})) return undefined;
  const from = parseDate(value.fromDate);
  const to = parseDate(value.toDate);
  // End-of-month preservation is only for calendar-aligned multi-day periods.
  const wholeMonths = Boolean(from && to && from.getUTCDate() === 1 && monthEnd(to) && value.fromDate !== value.toDate);
  return customRange(
    from ? formatDate(shiftDate(from, direction, unit)) : "",
    to ? formatDate(shiftDate(to, direction, unit, wholeMonths)) : "",
    bounds
  );
}

/** Jump to an exact anchor date, keeping the original calendar-day span and open side. */
export function jumpDateRange(
  value: PeriodFilterValue,
  date: string,
  bounds: DateNavigationBounds = {}
): PeriodFilterValue | undefined {
  const target = parseDate(date);
  if (!target || !validRange(value, {})) return undefined;
  if (value.preset === "all_time" || (!value.fromDate && !value.toDate)) return customRange(date, date, bounds);
  const anchor = parseDate(value.fromDate || value.toDate);
  if (!anchor) return undefined;
  const delta = target.getTime() - anchor.getTime();
  const move = (endpoint: string) => {
    const parsed = parseDate(endpoint);
    return parsed ? formatDate(new Date(parsed.getTime() + delta)) : "";
  };
  return customRange(move(value.fromDate), move(value.toDate), bounds);
}
