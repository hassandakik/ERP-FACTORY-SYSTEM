/**
 * A limited deletion grant counts calendar days inclusively in the company's
 * business timezone. Callers must provide server-resolved dates, not request
 * body dates. null is unlimited; all other guards must still run.
 */
function calendarDay(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date.getTime() / 86_400_000;
}

export function isWithinCustomDeleteWindow(
  days: number | null,
  recordDate: string | null,
  businessDate: string
): boolean {
  if (days === null) return true;
  if (!Number.isSafeInteger(days) || days < 1) return false;
  const record = calendarDay(recordDate);
  const today = calendarDay(businessDate);
  if (record === null || today === null) return false;
  const age = today - record;
  return age >= 0 && age < days;
}
