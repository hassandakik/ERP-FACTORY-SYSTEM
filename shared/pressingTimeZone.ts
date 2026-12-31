/**
 * Pressing production always uses Beirut local wall time for display, report
 * date boundaries and recording the daily production date.
 *
 * Save scan instants in UTC/timestamptz; never add a fixed +2 hour offset.
 * Beirut is UTC+2 in winter and UTC+3 during daylight saving time.
 */
export const PRESSING_TIME_ZONE = "Asia/Beirut" as const;

/** Today's production date (YYYY-MM-DD) in the pressing hall. */
export function pressingToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PRESSING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
