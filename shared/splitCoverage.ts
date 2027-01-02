// Anchor every boundary to the original day so short months never shift later dates.
export function coverageEnd(start: string, months: number) {
  if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error("Invalid coverage duration");
  const [year, month, day] = start.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  // If the anniversary day doesn't exist, include the entire short month.
  target.setUTCDate(Math.min(day - 1, last));
  return target.toISOString().slice(0, 10);
}

export function coverageDates(start: string, end: string, months: number) {
  if (coverageEnd(start, months) !== end) throw new Error("Coverage dates do not match duration");
  return Array.from({ length: months }, (_, i) => coverageEnd(start, i + 1));
}

/** Monthly anniversary, clamped to the last day of a shorter target month. */
export function monthlyAnniversary(start: string, months: number) {
  if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error("Invalid coverage duration");
  const [year, month, day] = start.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
}

/**
 * The end date a chosen number of months gives. Whole calendar months end on the last day of the last
 * month, so each month carries its own cost; any other start day ends on its anniversary.
 */
export function defaultCoverageEnd(start: string, months: number) {
  return start.endsWith("-01") ? coverageEnd(start, months) : monthlyAnniversary(start, months);
}

/** Include the selected end date once, even when it is a partial final month. */
export function anniversaryDates(start: string, end: string): string[] {
  if (start > end) throw new Error("Invalid split voucher date range");
  const dates: string[] = [];
  for (let i = 1; i <= 120; i++) {
    const date = monthlyAnniversary(start, i);
    if (date >= end) {
      dates.push(end);
      return dates;
    }
    dates.push(date);
  }
  throw new Error("A split voucher can cover at most 120 months");
}
